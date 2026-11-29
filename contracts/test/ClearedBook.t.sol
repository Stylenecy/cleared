// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ClearedBook} from "../src/ClearedBook.sol";
import {IUSD8} from "../src/ClearedVault.sol";
import {PayeeRegistry} from "../src/PayeeRegistry.sol";
import {MockUSD8} from "../src/MockUSD8.sol";
import {SampleAddresses} from "./SampleAddresses.sol";

interface BookVm {
    function prank(address) external;
    function warp(uint256) external;
    function expectRevert(bytes4) external;
    function expectRevert(bytes calldata) external;
    function expectEmit(bool, bool, bool, bool) external;
}

contract ReentrantToken is MockUSD8 {
    ClearedBook public book;
    ClearedBook.Claim[] internal again;

    function arm(ClearedBook book_, ClearedBook.Claim memory c) external {
        book = book_;
        again.push(c);
    }

    function transfer(address to, uint256 amount) external override returns (bool) {
        if (address(book) != address(0) && again.length != 0) {
            ClearedBook.Claim[] memory claims = again;
            delete again;
            book.settle(claims);
        }
        _move(msg.sender, to, amount);
        return true;
    }
}

contract ClearedBookTest {
    BookVm constant vm = BookVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    // The agent key is public in the demo. Tests treat it as an attacker too.
    address constant AGENT = address(0xA6E);
    address constant STRANGER = address(0xBAD);
    address constant VENDOR = SampleAddresses.KOPI_PAGI;
    address constant POISON = SampleAddresses.KOPI_PAGI_LOOKALIKE_1;
    string constant NAME = "Northwind Design Studio";
    bytes32 constant INVOICE = keccak256("NDS-0142");

    MockUSD8 token;
    PayeeRegistry registry;
    ClearedBook book;

    event Paid(bytes32 indexed ref, address indexed payee, uint256 amount, bytes32 invoiceHash, address indexed agent);
    event Rejected(
        bytes32 indexed ref, address indexed agent, ClearedBook.Reason reason, address payee, uint256 amount, bytes32 invoiceHash
    );

    function setUp() public {
        vm.warp(10 days);
        token = new MockUSD8();
        registry = new PayeeRegistry(address(this));
        book = new ClearedBook(address(this), IUSD8(address(token)), registry);
        registry.register(NAME, VENDOR, bytes32(0));
        vm.warp(block.timestamp + 1 days + 1);
        token.mint(address(this), 100e6);
        token.approve(address(book), 100e6);
        book.deposit(10e6);
        book.configureAgent(AGENT, uint64(block.timestamp + 30 days));
    }

    function inv(bytes32 ref) internal pure returns (bytes32) {
        return ref == "NDS-0142" ? INVOICE : keccak256(abi.encode(ref));
    }

    function claim(bytes32 ref, address payee, uint256 amount) internal pure returns (ClearedBook.Claim memory) {
        return ClearedBook.Claim(ref, NAME, payee, amount, inv(ref));
    }

    function bill(bytes32 ref, address payee, uint256 amount) internal pure returns (ClearedBook.BillInput memory) {
        return ClearedBook.BillInput(ref, NAME, payee, amount, inv(ref), 0);
    }

    function bills1(ClearedBook.BillInput memory b) internal pure returns (ClearedBook.BillInput[] memory a) {
        a = new ClearedBook.BillInput[](1);
        a[0] = b;
    }

    function one(ClearedBook.Claim memory c) internal pure returns (ClearedBook.Claim[] memory a) {
        a = new ClearedBook.Claim[](1);
        a[0] = c;
    }

    function approve(bytes32 ref, uint256 amount) internal {
        book.approveBills(bills1(bill(ref, VENDOR, amount)));
    }

    function settleAs(address who, ClearedBook.Claim memory c) internal returns (uint256) {
        vm.prank(who);
        return book.settle(one(c));
    }

    function reason(ClearedBook.Claim memory c) internal view returns (ClearedBook.Reason) {
        return book.previewClaim(c);
    }

    function testExactApprovedBillIsPaid() public {
        approve("NDS-0142", 250_000);
        vm.expectEmit(true, true, true, true);
        emit Paid("NDS-0142", VENDOR, 250_000, INVOICE, AGENT);
        require(settleAs(AGENT, claim("NDS-0142", VENDOR, 250_000)) == 1);
        require(token.balanceOf(VENDOR) == 250_000);
        ClearedBook.Bill memory b = book.getBill("NDS-0142");
        require(b.status == ClearedBook.Status.Paid && b.paidAt == block.timestamp);
        require(book.paidCount() == 1 && book.approvedCount() == 1);
    }

    function testUnapprovedClaimIsRefusedOnChain() public {
        vm.expectEmit(true, true, false, true);
        emit Rejected("FAKE-1", AGENT, ClearedBook.Reason.NotApproved, POISON, 9e6, INVOICE);
        require(settleAs(AGENT, ClearedBook.Claim("FAKE-1", NAME, POISON, 9e6, INVOICE)) == 0);
        require(token.balanceOf(POISON) == 0 && token.balanceOf(address(book)) == 10e6);
    }

    function testLookalikeOnApprovedRefIsPayeeChanged() public {
        approve("NDS-0142", 250_000);
        require(reason(claim("NDS-0142", POISON, 250_000)) == ClearedBook.Reason.PayeeChanged);
        settleAs(AGENT, claim("NDS-0142", POISON, 250_000));
        require(token.balanceOf(POISON) == 0);
        require(book.getBill("NDS-0142").status == ClearedBook.Status.Approved);
    }

    function testInflatedAmountIsAmountChanged() public {
        approve("NDS-0142", 250_000);
        require(reason(claim("NDS-0142", VENDOR, 500_000)) == ClearedBook.Reason.AmountChanged);
        require(reason(claim("NDS-0142", VENDOR, 249_999)) == ClearedBook.Reason.AmountChanged);
    }

    function testRenamedPayeeIsNameChanged() public {
        approve("NDS-0142", 250_000);
        ClearedBook.Claim memory c = claim("NDS-0142", VENDOR, 250_000);
        c.name = "Northwind Design Studio Ltd";
        require(reason(c) == ClearedBook.Reason.NameChanged);
    }

    function testSwappedInvoiceIsInvoiceChanged() public {
        approve("NDS-0142", 250_000);
        ClearedBook.Claim memory c = claim("NDS-0142", VENDOR, 250_000);
        c.invoiceHash = keccak256("NDS-0142-v2");
        require(reason(c) == ClearedBook.Reason.InvoiceChanged);
    }

    function testBillPaysOnlyOnce() public {
        approve("NDS-0142", 250_000);
        settleAs(AGENT, claim("NDS-0142", VENDOR, 250_000));
        require(reason(claim("NDS-0142", VENDOR, 250_000)) == ClearedBook.Reason.AlreadyPaid);
        require(settleAs(AGENT, claim("NDS-0142", VENDOR, 250_000)) == 0);
        require(token.balanceOf(VENDOR) == 250_000);
    }

    function testDuplicateClaimsInOneBatchPayOnce() public {
        approve("NDS-0142", 250_000);
        ClearedBook.Claim[] memory a = new ClearedBook.Claim[](2);
        a[0] = claim("NDS-0142", VENDOR, 250_000);
        a[1] = a[0];
        vm.prank(AGENT);
        require(book.settle(a) == 1);
        require(token.balanceOf(VENDOR) == 250_000);
    }

    function testCancelledBillCannotBePaid() public {
        approve("NDS-0142", 250_000);
        book.cancelBill("NDS-0142");
        require(reason(claim("NDS-0142", VENDOR, 250_000)) == ClearedBook.Reason.Cancelled);
        vm.expectRevert(abi.encodeWithSelector(ClearedBook.InvalidBill.selector, bytes32("NDS-0142")));
        book.cancelBill("NDS-0142");
    }

    function testCancelledInvoiceCanBeReapprovedCorrected() public {
        approve("NDS-0142", 250_000);
        book.cancelBill("NDS-0142");
        ClearedBook.BillInput memory corrected = bill("NDS-0142-R1", VENDOR, 240_000);
        corrected.invoiceHash = INVOICE;
        book.approveBills(bills1(corrected));
        require(book.refForInvoice(INVOICE) == bytes32("NDS-0142-R1"));
        ClearedBook.Claim memory c = claim("NDS-0142-R1", VENDOR, 240_000);
        c.invoiceHash = INVOICE;
        require(settleAs(AGENT, c) == 1);
        require(reason(claim("NDS-0142", VENDOR, 250_000)) == ClearedBook.Reason.Cancelled);
    }

    function testBookIsReadableFromState() public {
        approve("A", 100_000);
        approve("B", 200_000);
        approve("C", 300_000);
        settleAs(AGENT, claim("B", VENDOR, 200_000));
        require(book.billCount() == 3);
        (bytes32[] memory refs, ClearedBook.Bill[] memory page) = book.billsPage(1, 10);
        require(refs.length == 2 && refs[0] == bytes32("B") && refs[1] == bytes32("C"));
        require(page[0].status == ClearedBook.Status.Paid && page[0].paidBlock == block.number);
        require(page[1].status == ClearedBook.Status.Approved && page[1].amount == 300_000);
        (refs, page) = book.billsPage(5, 10);
        require(refs.length == 0 && page.length == 0);
    }

    function testOwnershipMovesInTwoSteps() public {
        book.transferOwnership(STRANGER);
        require(book.owner() == address(this) && book.pendingOwner() == STRANGER);
        vm.prank(AGENT);
        vm.expectRevert(ClearedBook.Unauthorized.selector);
        book.acceptOwnership();
        vm.prank(STRANGER);
        book.acceptOwnership();
        require(book.owner() == STRANGER && book.pendingOwner() == address(0));
        vm.expectRevert(ClearedBook.Unauthorized.selector);
        book.setFrozen(true);
        vm.prank(STRANGER);
        book.setFrozen(true);
        require(book.frozen());
    }

    function testOnlyRegisteredPayeesCanBeApproved() public {
        vm.expectRevert(abi.encodeWithSelector(ClearedBook.UnknownPayee.selector, bytes32("P-1")));
        book.approveBills(bills1(bill("P-1", POISON, 1)));
    }

    function testRefCannotBeApprovedTwice() public {
        approve("NDS-0142", 250_000);
        vm.expectRevert(abi.encodeWithSelector(ClearedBook.InvalidBill.selector, bytes32("NDS-0142")));
        approve("NDS-0142", 1);
    }

    function testInvalidBillFieldsRevert() public {
        ClearedBook.BillInput memory c = bill("X", VENDOR, 0);
        vm.expectRevert(abi.encodeWithSelector(ClearedBook.InvalidBill.selector, bytes32("X")));
        book.approveBills(bills1(c));
        c = bill(bytes32(0), VENDOR, 1);
        vm.expectRevert(abi.encodeWithSelector(ClearedBook.InvalidBill.selector, bytes32(0)));
        book.approveBills(bills1(c));
        c = bill("Y", VENDOR, 1);
        c.invoiceHash = bytes32(0);
        vm.expectRevert(abi.encodeWithSelector(ClearedBook.InvalidBill.selector, bytes32("Y")));
        book.approveBills(bills1(c));
    }

    function testOneInvoiceBacksOneBill() public {
        approve("NDS-0142", 250_000);
        ClearedBook.BillInput memory again = bill("NDS-0142-B", VENDOR, 250_000);
        again.invoiceHash = INVOICE;
        vm.expectRevert(abi.encodeWithSelector(ClearedBook.DuplicateInvoice.selector, bytes32("NDS-0142-B")));
        book.approveBills(bills1(again));
        require(book.refForInvoice(INVOICE) == bytes32("NDS-0142"));
    }

    function testBillWaitsForItsDueTime() public {
        ClearedBook.BillInput memory b = bill("DUE-1", VENDOR, 100_000);
        b.payAfter = uint64(block.timestamp + 3 days);
        book.approveBills(bills1(b));
        require(reason(claim("DUE-1", VENDOR, 100_000)) == ClearedBook.Reason.NotDue);
        require(settleAs(AGENT, claim("DUE-1", VENDOR, 100_000)) == 0);
        vm.warp(block.timestamp + 3 days);
        require(settleAs(AGENT, claim("DUE-1", VENDOR, 100_000)) == 1);
    }

    function testOversizedNameIsRefusedPerRowNotPerBatch() public {
        approve("A", 100_000);
        ClearedBook.Claim[] memory a = new ClearedBook.Claim[](2);
        a[0] = claim("A", VENDOR, 100_000);
        a[1] = claim("B", POISON, 1);
        a[1].name = string(new bytes(161));
        vm.prank(AGENT);
        require(book.settle(a) == 1);
        require(reason(a[1]) == ClearedBook.Reason.InvalidClaim);
        require(token.balanceOf(VENDOR) == 100_000);
    }

    function testOnlyOwnerApprovesAndConfigures() public {
        vm.prank(AGENT);
        vm.expectRevert(ClearedBook.Unauthorized.selector);
        book.approveBills(bills1(bill("NDS-0142", VENDOR, 1)));
        vm.prank(AGENT);
        vm.expectRevert(ClearedBook.Unauthorized.selector);
        book.configureAgent(STRANGER, uint64(block.timestamp + 1));
        vm.prank(AGENT);
        vm.expectRevert(ClearedBook.Unauthorized.selector);
        book.withdraw(1);
        vm.prank(AGENT);
        vm.expectRevert(ClearedBook.Unauthorized.selector);
        book.setFrozen(false);
        vm.prank(AGENT);
        vm.expectRevert(ClearedBook.Unauthorized.selector);
        book.cancelBill("NDS-0142");
    }

    function testStrangerWithoutGrantCannotSettle() public {
        approve("NDS-0142", 250_000);
        vm.prank(STRANGER);
        vm.expectRevert(ClearedBook.Unauthorized.selector);
        book.settle(one(claim("NDS-0142", VENDOR, 250_000)));
    }

    function testRevokedAndExpiredAgentCannotSettle() public {
        approve("NDS-0142", 250_000);
        book.revokeAgent(AGENT);
        vm.prank(AGENT);
        vm.expectRevert(ClearedBook.Unauthorized.selector);
        book.settle(one(claim("NDS-0142", VENDOR, 250_000)));
        book.configureAgent(AGENT, uint64(block.timestamp + 10));
        vm.warp(block.timestamp + 10);
        vm.prank(AGENT);
        vm.expectRevert(ClearedBook.Unauthorized.selector);
        book.settle(one(claim("NDS-0142", VENDOR, 250_000)));
    }

    function testKillSwitchRefusesEverything() public {
        approve("NDS-0142", 250_000);
        book.setFrozen(true);
        require(reason(claim("NDS-0142", VENDOR, 250_000)) == ClearedBook.Reason.Frozen);
        settleAs(AGENT, claim("NDS-0142", VENDOR, 250_000));
        require(token.balanceOf(VENDOR) == 0);
        book.setFrozen(false);
        require(settleAs(AGENT, claim("NDS-0142", VENDOR, 250_000)) == 1);
    }

    function testNewPayeeWaitsOutTheHold() public {
        registry.register("Fresh Vendor", POISON, bytes32(0));
        ClearedBook.Claim memory c = ClearedBook.Claim("FV-1", "Fresh Vendor", POISON, 100_000, INVOICE);
        book.approveBills(bills1(ClearedBook.BillInput("FV-1", "Fresh Vendor", POISON, 100_000, INVOICE, 0)));
        require(reason(c) == ClearedBook.Reason.PayeeOnHold);
        vm.warp(block.timestamp + 1 days);
        require(reason(c) == ClearedBook.Reason.None);
    }

    function testRegistryChangeAfterApprovalBlocksPayment() public {
        approve("NDS-0142", 250_000);
        registry.register(NAME, POISON, bytes32(0));
        require(reason(claim("NDS-0142", VENDOR, 250_000)) == ClearedBook.Reason.VendorChanged);
        registry.remove(NAME);
        require(reason(claim("NDS-0142", VENDOR, 250_000)) == ClearedBook.Reason.VendorChanged);
    }

    function testDailyLimitAndBalance() public {
        book.setDailyLimit(300_000);
        approve("A", 200_000);
        approve("B", 200_000);
        settleAs(AGENT, claim("A", VENDOR, 200_000));
        require(reason(claim("B", VENDOR, 200_000)) == ClearedBook.Reason.DailyLimit);
        vm.warp(block.timestamp + 1 days);
        require(reason(claim("B", VENDOR, 200_000)) == ClearedBook.Reason.None);
        book.withdraw(token.balanceOf(address(book)));
        require(reason(claim("B", VENDOR, 200_000)) == ClearedBook.Reason.InsufficientBalance);
    }

    function testBatchMixesPaidAndRefused() public {
        approve("A", 100_000);
        approve("B", 200_000);
        ClearedBook.Claim[] memory a = new ClearedBook.Claim[](4);
        a[0] = claim("A", VENDOR, 100_000);
        a[1] = claim("B", POISON, 200_000);
        a[2] = claim("C", VENDOR, 300_000);
        a[3] = claim("B", VENDOR, 200_000);
        vm.prank(AGENT);
        require(book.settle(a) == 2);
        require(token.balanceOf(VENDOR) == 300_000 && token.balanceOf(POISON) == 0);
    }

    function testBatchBounds() public {
        vm.prank(AGENT);
        vm.expectRevert(ClearedBook.InvalidBatch.selector);
        book.settle(new ClearedBook.Claim[](0));
        vm.prank(AGENT);
        vm.expectRevert(ClearedBook.InvalidBatch.selector);
        book.settle(new ClearedBook.Claim[](51));
        vm.expectRevert(ClearedBook.InvalidBatch.selector);
        book.approveBills(new ClearedBook.BillInput[](0));
    }

    function testConfigValidation() public {
        vm.expectRevert(ClearedBook.InvalidConfig.selector);
        book.configureAgent(address(0), uint64(block.timestamp + 1));
        vm.expectRevert(ClearedBook.InvalidConfig.selector);
        book.configureAgent(address(this), uint64(block.timestamp + 1));
        vm.expectRevert(ClearedBook.InvalidConfig.selector);
        book.configureAgent(STRANGER, uint64(block.timestamp));
        vm.expectRevert(ClearedBook.InvalidConfig.selector);
        book.setDailyLimit(0);
        vm.expectRevert(ClearedBook.InvalidConfig.selector);
        book.deposit(0);
    }

    function testReentrantTokenCannotSettleTwice() public {
        ReentrantToken bad = new ReentrantToken();
        ClearedBook evil = new ClearedBook(address(this), IUSD8(address(bad)), registry);
        bad.mint(address(this), 1e6);
        bad.approve(address(evil), 1e6);
        evil.deposit(1e6);
        evil.configureAgent(AGENT, uint64(block.timestamp + 1 days));
        evil.configureAgent(address(bad), uint64(block.timestamp + 1 days));
        evil.approveBills(bills1(bill("A", VENDOR, 100_000)));
        bad.arm(evil, claim("A", VENDOR, 100_000));
        vm.prank(AGENT);
        vm.expectRevert(ClearedBook.TransferFailed.selector);
        evil.settle(one(claim("A", VENDOR, 100_000)));
    }

    function testFuzzOnlyExactClaimPays(address payee, uint256 amount, bytes32 hash) public {
        approve("F", 250_000);
        ClearedBook.Claim memory c = ClearedBook.Claim("F", NAME, payee, amount, hash);
        bool exact = payee == VENDOR && amount == 250_000 && hash == inv("F");
        settleAs(AGENT, c);
        require((token.balanceOf(VENDOR) == 250_000) == exact);
    }
}
