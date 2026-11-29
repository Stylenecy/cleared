// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {PayeeRegistry} from "./PayeeRegistry.sol";
import {IUSD8} from "./ClearedVault.sol";

/// @title ClearedBook
/// @notice A bill book for stablecoin payables. The owner approves bills once
/// (reference, payee name, address, amount, invoice hash). An agent can only
/// settle a bill that matches the approved entry field for field, so the agent
/// key does not decide where money goes or how much moves. Every refused claim
/// is recorded on-chain with its reason, which makes the book its own
/// reconciliation: each payment points at the bill it settled.
contract ClearedBook {
    address public owner;
    /// Two-step ownership: the owner key is the one key that must stay secret.
    address public pendingOwner;
    IUSD8 public immutable token;
    PayeeRegistry public immutable registry;

    uint256 public constant MAX_ITEMS = 50;
    uint256 public constant MAX_NAME = 160;

    bool public frozen;
    uint256 public dailyLimit = 1e6;
    mapping(uint256 => uint256) public dailySpent;
    uint256 private entered;

    enum Status {
        None,
        Approved,
        Paid,
        Cancelled
    }

    enum Reason {
        None,
        NotApproved,
        AlreadyPaid,
        Cancelled,
        PayeeChanged,
        NameChanged,
        AmountChanged,
        InvoiceChanged,
        VendorChanged,
        PayeeOnHold,
        NotDue,
        InvalidClaim,
        Frozen,
        DailyLimit,
        InsufficientBalance
    }

    struct Bill {
        string name;
        address payee;
        uint256 amount;
        bytes32 invoiceHash;
        uint64 payAfter;
        uint64 approvedAt;
        uint64 paidAt;
        uint64 paidBlock;
        Status status;
    }

    /// What the owner approves: the bill plus the earliest time it may be paid.
    struct BillInput {
        bytes32 ref;
        string name;
        address payee;
        uint256 amount;
        bytes32 invoiceHash;
        uint64 payAfter;
    }

    /// What an agent claims it read from an invoice.
    struct Claim {
        bytes32 ref;
        string name;
        address payee;
        uint256 amount;
        bytes32 invoiceHash;
    }

    mapping(bytes32 => Bill) private bills;
    /// Every approved reference, in approval order, so the book can be read
    /// from contract state instead of a bounded window of logs.
    bytes32[] private refs;
    /// One invoice document can back only one bill.
    mapping(bytes32 => bytes32) public refForInvoice;
    mapping(address => uint64) public agentExpiresAt;
    uint256 public approvedCount;
    uint256 public paidCount;
    /// Running totals: balance == totalDeposited - totalWithdrawn - totalPaid
    /// (plus any tokens sent to the book directly). Anyone can check it with eth_call.
    uint256 public totalDeposited;
    uint256 public totalWithdrawn;
    uint256 public totalPaid;

    error Unauthorized();
    error InvalidConfig();
    error InvalidBill(bytes32 ref);
    error UnknownPayee(bytes32 ref);
    error DuplicateInvoice(bytes32 ref);
    error InvalidBatch();
    error TransferFailed();
    error Reentrancy();

    event AgentConfigured(address indexed agent, uint64 expiresAt);
    event AgentRevoked(address indexed agent);
    event FreezeChanged(bool frozen);
    event DailyLimitChanged(uint256 limit);
    event BillApproved(
        bytes32 indexed ref, address indexed payee, uint256 amount, bytes32 invoiceHash, uint64 payAfter, string name
    );
    event BillCancelled(bytes32 indexed ref);
    event Paid(bytes32 indexed ref, address indexed payee, uint256 amount, bytes32 invoiceHash, address indexed agent);
    event Rejected(
        bytes32 indexed ref, address indexed agent, Reason reason, address payee, uint256 amount, bytes32 invoiceHash
    );
    event Withdrawn(address indexed owner, uint256 amount);
    event OwnershipTransferStarted(address indexed owner, address indexed pendingOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier locked() {
        if (entered != 0) revert Reentrancy();
        entered = 1;
        _;
        entered = 0;
    }

    constructor(address owner_, IUSD8 token_, PayeeRegistry registry_) {
        if (owner_ == address(0) || address(registry_) == address(0) || token_.decimals() != 6) revert InvalidConfig();
        owner = owner_;
        token = token_;
        registry = registry_;
    }

    // ----- owner -----

    /// Approve what is owed, usually a batch already approved in the treasury's
    /// own workflow. Only payees already in the registry can be put on the book;
    /// the 24-hour hold for new payees still applies at payment.
    function approveBills(BillInput[] calldata items) external onlyOwner {
        if (items.length == 0 || items.length > MAX_ITEMS) revert InvalidBatch();
        for (uint256 i; i < items.length; ++i) {
            BillInput calldata c = items[i];
            if (
                c.ref == bytes32(0) || c.amount == 0 || c.payee == address(0) || c.invoiceHash == bytes32(0)
                    || bytes(c.name).length == 0 || bytes(c.name).length > MAX_NAME
                    || bills[c.ref].status != Status.None
            ) revert InvalidBill(c.ref);
            if (refForInvoice[c.invoiceHash] != bytes32(0)) revert DuplicateInvoice(c.ref);
            if (!registry.isVerified(c.name, c.payee)) revert UnknownPayee(c.ref);
            bills[c.ref] = Bill(
                c.name, c.payee, c.amount, c.invoiceHash, c.payAfter, uint64(block.timestamp), 0, 0, Status.Approved
            );
            refs.push(c.ref);
            refForInvoice[c.invoiceHash] = c.ref;
            ++approvedCount;
            emit BillApproved(c.ref, c.payee, c.amount, c.invoiceHash, c.payAfter, c.name);
        }
    }

    function cancelBill(bytes32 ref) external onlyOwner {
        if (bills[ref].status != Status.Approved) revert InvalidBill(ref);
        bills[ref].status = Status.Cancelled;
        // The invoice can be approved again under a corrected bill.
        delete refForInvoice[bills[ref].invoiceHash];
        emit BillCancelled(ref);
    }

    function transferOwnership(address next) external onlyOwner {
        pendingOwner = next;
        emit OwnershipTransferStarted(owner, next);
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner || msg.sender == address(0)) revert Unauthorized();
        emit OwnershipTransferred(owner, msg.sender);
        owner = msg.sender;
        pendingOwner = address(0);
    }

    function configureAgent(address agent, uint64 expiresAt) external onlyOwner {
        if (agent == address(0) || agent == owner || expiresAt <= block.timestamp) revert InvalidConfig();
        agentExpiresAt[agent] = expiresAt;
        emit AgentConfigured(agent, expiresAt);
    }

    function revokeAgent(address agent) external onlyOwner {
        agentExpiresAt[agent] = 0;
        emit AgentRevoked(agent);
    }

    function setFrozen(bool value) external onlyOwner {
        frozen = value;
        emit FreezeChanged(value);
    }

    function setDailyLimit(uint256 limit) external onlyOwner {
        if (limit == 0) revert InvalidConfig();
        dailyLimit = limit;
        emit DailyLimitChanged(limit);
    }

    function deposit(uint256 amount) external onlyOwner locked {
        if (amount == 0) revert InvalidConfig();
        totalDeposited += amount;
        _transfer(abi.encodeCall(token.transferFrom, (msg.sender, address(this), amount)));
    }

    function withdraw(uint256 amount) external onlyOwner locked {
        totalWithdrawn += amount;
        _transfer(abi.encodeCall(token.transfer, (owner, amount)));
        emit Withdrawn(owner, amount);
    }

    // ----- agent -----

    /// Settle bills. Each claim is paid only if it matches an approved bill
    /// exactly; otherwise it is refused with a reason and nothing moves.
    function settle(Claim[] calldata claims) external locked returns (uint256 paid) {
        if (agentExpiresAt[msg.sender] <= block.timestamp) revert Unauthorized();
        if (claims.length == 0 || claims.length > MAX_ITEMS) revert InvalidBatch();
        for (uint256 i; i < claims.length; ++i) {
            Claim calldata c = claims[i];
            Reason reason = _reason(c);
            if (reason != Reason.None) {
                emit Rejected(c.ref, msg.sender, reason, c.payee, c.amount, c.invoiceHash);
                continue;
            }
            Bill storage b = bills[c.ref];
            b.status = Status.Paid;
            b.paidAt = uint64(block.timestamp);
            b.paidBlock = uint64(block.number);
            ++paidCount;
            ++paid;
            dailySpent[block.timestamp / 1 days] += b.amount;
            totalPaid += b.amount;
            _transfer(abi.encodeCall(token.transfer, (b.payee, b.amount)));
            emit Paid(c.ref, b.payee, b.amount, b.invoiceHash, msg.sender);
        }
    }

    // ----- views -----

    function previewClaim(Claim calldata c) external view returns (Reason) {
        return _reason(c);
    }

    function getBill(bytes32 ref) external view returns (Bill memory) {
        return bills[ref];
    }

    function billCount() external view returns (uint256) {
        return refs.length;
    }

    /// A page of the book in approval order.
    function billsPage(uint256 start, uint256 count)
        external
        view
        returns (bytes32[] memory pageRefs, Bill[] memory page)
    {
        uint256 end = start + count;
        if (end > refs.length) end = refs.length;
        if (start > end) start = end;
        pageRefs = new bytes32[](end - start);
        page = new Bill[](end - start);
        for (uint256 i = start; i < end; ++i) {
            pageRefs[i - start] = refs[i];
            page[i - start] = bills[refs[i]];
        }
    }

    function dailyRemaining() external view returns (uint256) {
        uint256 spent = dailySpent[block.timestamp / 1 days];
        return spent < dailyLimit ? dailyLimit - spent : 0;
    }

    function _reason(Claim calldata c) private view returns (Reason) {
        if (frozen) return Reason.Frozen;
        if (bytes(c.name).length > MAX_NAME) return Reason.InvalidClaim;
        Bill storage b = bills[c.ref];
        if (b.status == Status.None) return Reason.NotApproved;
        if (b.status == Status.Paid) return Reason.AlreadyPaid;
        if (b.status == Status.Cancelled) return Reason.Cancelled;
        if (c.payee != b.payee) return Reason.PayeeChanged;
        if (keccak256(bytes(c.name)) != keccak256(bytes(b.name))) return Reason.NameChanged;
        if (c.amount != b.amount) return Reason.AmountChanged;
        if (c.invoiceHash != b.invoiceHash) return Reason.InvoiceChanged;
        // The registry can change after approval (removed or re-pointed payee).
        if (!registry.isVerified(b.name, b.payee)) return Reason.VendorChanged;
        if (registry.holdRemaining(b.name, b.payee) > 0) return Reason.PayeeOnHold;
        if (block.timestamp < b.payAfter) return Reason.NotDue;
        uint256 spentToday = dailySpent[block.timestamp / 1 days];
        if (spentToday >= dailyLimit || b.amount > dailyLimit - spentToday) return Reason.DailyLimit;
        if (b.amount > token.balanceOf(address(this))) return Reason.InsufficientBalance;
        return Reason.None;
    }

    function _transfer(bytes memory data) private {
        (bool ok, bytes memory result) = address(token).call(data);
        if (!ok || (result.length != 0 && !abi.decode(result, (bool)))) revert TransferFailed();
    }
}
