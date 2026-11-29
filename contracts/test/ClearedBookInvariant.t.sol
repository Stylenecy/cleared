// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ClearedBook} from "../src/ClearedBook.sol";
import {IUSD8} from "../src/ClearedVault.sol";
import {PayeeRegistry} from "../src/PayeeRegistry.sol";
import {MockUSD8} from "../src/MockUSD8.sol";
import {SampleAddresses} from "./SampleAddresses.sol";

interface WarpVm {
    function warp(uint256) external;
}

/// Plays the holder of the PUBLIC agent key: any claim, any time, any order.
contract PublicKeyHolder {
    WarpVm constant vm = WarpVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    ClearedBook public immutable book;
    address public constant VENDOR = SampleAddresses.KOPI_PAGI;
    string public constant NAME = "Northwind Design Studio";
    bytes32[] public refs;
    uint256 public earlyPayments;
    uint256 public calls;

    constructor(ClearedBook book_, bytes32[] memory refs_) {
        book = book_;
        refs = refs_;
    }

    function attackers(uint256 i) public view returns (address) {
        return [SampleAddresses.KOPI_PAGI_LOOKALIKE_1, address(0xBAD), address(this)][i % 3];
    }

    function claim(uint256 seed, uint256 amount, bytes32 hash) external {
        ++calls;
        bytes32 ref = seed % 4 == 0 ? keccak256(abi.encode(seed)) : refs[seed % refs.length];
        ClearedBook.Bill memory b = book.getBill(ref);
        ClearedBook.Claim[] memory c = new ClearedBook.Claim[](1);
        c[0] = ClearedBook.Claim(
            ref,
            seed % 7 == 0 ? "Me" : NAME,
            seed % 3 == 0 ? attackers(seed / 3) : VENDOR,
            seed % 2 == 0 ? b.amount : amount,
            seed % 5 == 0 ? hash : b.invoiceHash
        );
        if (book.settle(c) == 1 && block.timestamp < b.payAfter) ++earlyPayments;
    }

    function claimExact(uint256 seed) external {
        ++calls;
        bytes32 ref = refs[seed % refs.length];
        ClearedBook.Bill memory b = book.getBill(ref);
        ClearedBook.Claim[] memory c = new ClearedBook.Claim[](1);
        c[0] = ClearedBook.Claim(ref, b.name, b.payee, b.amount, b.invoiceHash);
        if (book.settle(c) == 1 && block.timestamp < b.payAfter) ++earlyPayments;
    }

    function wait(uint256 secondsAhead) external {
        vm.warp(block.timestamp + (secondsAhead % 2 days));
    }
}

contract ClearedBookInvariantTest {
    WarpVm constant vm = WarpVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 constant DEPOSIT = 50e6;
    MockUSD8 token;
    ClearedBook book;
    PublicKeyHolder holder;

    function setUp() public {
        vm.warp(10 days);
        token = new MockUSD8();
        PayeeRegistry registry = new PayeeRegistry(address(this));
        book = new ClearedBook(address(this), IUSD8(address(token)), registry);
        registry.register("Northwind Design Studio", SampleAddresses.KOPI_PAGI, bytes32(0));
        vm.warp(block.timestamp + 1 days + 1);
        token.mint(address(this), DEPOSIT);
        token.approve(address(book), DEPOSIT);
        book.deposit(DEPOSIT);
        book.setDailyLimit(DEPOSIT);
        bytes32[] memory refs = new bytes32[](6);
        ClearedBook.BillInput[] memory bills = new ClearedBook.BillInput[](6);
        for (uint256 i; i < 6; ++i) {
            refs[i] = keccak256(abi.encode("bill", i));
            bills[i] = ClearedBook.BillInput(
                refs[i],
                "Northwind Design Studio",
                SampleAddresses.KOPI_PAGI,
                (i + 1) * 100_000,
                keccak256(abi.encode("invoice", i)),
                uint64(block.timestamp + i * 12 hours)
            );
        }
        book.approveBills(bills);
        holder = new PublicKeyHolder(book, refs);
        book.configureAgent(address(holder), uint64(block.timestamp + 3650 days));
    }

    function targetContracts() public view returns (address[] memory t) {
        t = new address[](1);
        t[0] = address(holder);
    }

    /// Nothing ever reaches an address outside the book.
    function invariant_noStrangerIsPaid() public view {
        for (uint256 i; i < 3; ++i) require(token.balanceOf(holder.attackers(i)) == 0, "stranger paid");
    }

    /// Every tUSD8 that left the book is an approved bill paid in full, once.
    function invariant_outflowEqualsPaidBills() public view {
        (, ClearedBook.Bill[] memory page) = book.billsPage(0, 100);
        uint256 paid;
        uint256 count;
        for (uint256 i; i < page.length; ++i) {
            if (page[i].status == ClearedBook.Status.Paid) {
                paid += page[i].amount;
                ++count;
            }
        }
        require(token.balanceOf(SampleAddresses.KOPI_PAGI) == paid, "vendor balance");
        require(token.balanceOf(address(book)) + paid == DEPOSIT, "conservation");
        require(book.paidCount() == count, "paid count");
        require(book.totalPaid() == paid, "total paid");
        require(
            token.balanceOf(address(book)) == book.totalDeposited() - book.totalWithdrawn() - book.totalPaid(),
            "book equation"
        );
    }

    /// No bill is paid before its due time.
    function invariant_neverEarly() public view {
        require(holder.earlyPayments() == 0, "paid early");
    }
}
