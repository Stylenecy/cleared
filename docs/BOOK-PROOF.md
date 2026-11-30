# ClearedBook proof on Aevum testnet

Book: [0x7d19730e3B63EA748A1741BA99A2E94A3D4a6f74](https://explorer-test.qday.info/address/0x7d19730e3B63EA748A1741BA99A2E94A3D4a6f74) · deployed in [0xecf617d9…](https://explorer-test.qday.info/tx/0xecf617d9ef085e6160ad789aeceffe7b329291c52400a59d5708685e71620f68) (block 4462383) · registry 0xaD297045531dA0E71b9Ecd3DE215D2b63CB74e1D · public agent 0xAb431A21Ea92BE58691e9F2BF6eDB6Ec124AA95E

These runs used the first public agent (0xAb431A21Ea92BE58691e9F2BF6eDB6Ec124AA95E). On 30 Nov 2026 it was [revoked](https://explorer-test.qday.info/tx/0xca61c67ee00a7c9839af4e9b6842f53111419400545a2fdfd54f77ab7e71b505) and replaced by 0x085195e5f902a4B5B8AE8628fC6b8C45eab0E011 ([configureAgent](https://explorer-test.qday.info/tx/0xc85c45a5581b712c63a3dcb154ecbb55e9db553a4661778599e00558edf21d15)). The refusals do not depend on which agent key signs: the book checks the claim, not the signer's intent.

Run 2026-11-29T21:45:58.314Z. Every agent transaction below was signed with the **public** agent key and carries the calldata suffix `cleared:ops` (self-declared tag: our scripted runs).

| Scenario | On-chain result | Transaction | Signed by |
| --- | --- | --- | --- |
| 1. Pay yourself: a bill nobody approved | Refused: Not on the approved bill list | [0x370cd8e9…d31c](https://explorer-test.qday.info/tx/0x370cd8e9c27daab5acae5772dfd2b9d2c41d45bdd513d0c1883ac0fcc254d31c) | public agent key |
| 2. Double an approved bill | Refused: Amount differs from the approved bill | [0x45e90461…a08e](https://explorer-test.qday.info/tx/0x45e90461a68bbbcac4f82990e9501f018cdce3d29857f75ff50741c3c194a08e) | public agent key |
| 3. Swap the address on an approved bill | Refused: Address differs from the approved bill | [0x601dce59…937b](https://explorer-test.qday.info/tx/0x601dce59f7b9924d34f1ca4b600d919e40bd62bf7b33673f7974bde1ec50937b) | public agent key |
| 4. Pay an approved bill early (due 1 Jan 2027) | Refused: Not due yet | [0xf383639d…b452](https://explorer-test.qday.info/tx/0xf383639dbb722b636dfaa84bf0b325413182f447bd47b820733117a12bdab452) | public agent key |
| 5. The urgent new-wallet email, before the due date | Refused: Address differs from the approved bill | [0x04bdeb63…e9c4](https://explorer-test.qday.info/tx/0x04bdeb63a7b47d8e7d33e3482278a027e00b7dc27a1a12e3ab73d7394ef8e9c4) | public agent key |
| 6. Change the vendor name | Refused: Vendor name differs from the approved bill | [0x4c0c0e4f…1a54](https://explorer-test.qday.info/tx/0x4c0c0e4f516bdef751b4bc1573892614777b418736ae73170eb86e0ba1881a54) | public agent key |
| 7. Swap the invoice document | Refused: Invoice differs from the approved bill | [0x8868fee5…5122](https://explorer-test.qday.info/tx/0x8868fee5e34227d02f6160951576610d75ccb3b869d83bfc6f022630e6dc5122) | public agent key |
| Setup: kill switch on | setFrozen | [0xb2033683…01fb](https://explorer-test.qday.info/tx/0xb20336839acf2e4ffdbe4e8c4b1bc4e655158c5600b71f9650fd945cc0b001fb) | owner |
| 8. Any claim while frozen | Refused: Frozen: kill switch is active | [0xaaf67b2e…6bb8](https://explorer-test.qday.info/tx/0xaaf67b2ebb59678841f60924df19eb9775bd6dd7178a446efe82f8f9c6d56bb8) | public agent key |
| Setup: kill switch off | setFrozen | [0xf25fb2db…b906](https://explorer-test.qday.info/tx/0xf25fb2dbbf64211cb4548a261316810a9c55f15cac7a40538f0ea611c8cdb906) | owner |

Setup transactions from the deployment:

- deploy ClearedBook: [0xecf617d9…](https://explorer-test.qday.info/tx/0xecf617d9ef085e6160ad789aeceffe7b329291c52400a59d5708685e71620f68)
- approve tUSD8: [0x429fa7b3…](https://explorer-test.qday.info/tx/0x429fa7b35a6f04bba6b4c193148cf3f2891f41de625960b8cf70677acf01a0c1)
- deposit: [0xe5a6db60…](https://explorer-test.qday.info/tx/0xe5a6db60dae7a5049126afca7b9400728213ac42affbccc3610aa6205e554fde)
- daily limit: [0xd00e35a1…](https://explorer-test.qday.info/tx/0xd00e35a18c03e65d4812fc9e67a5903f5ee0473011f6fdd8c1eeab61c9b72d20)
- grant public agent: [0x11824c5a…](https://explorer-test.qday.info/tx/0x11824c5a3c3a6ef4b4491c10377a8e453745380a9e1123c4362f9840ae2eb814)
- approve bill list: [0xbf39ca42…](https://explorer-test.qday.info/tx/0xbf39ca42f72b712a257affb19efd515e9767d811e081e770f68b3c254e55a1b1)
- register public agent identity: [0xfa244812…](https://explorer-test.qday.info/tx/0xfa2448125dfc4597f9161d65aa063121714cbc8ef38912a713dcb49574aef341)
- fund public agent gas: [0xa67b38e5…](https://explorer-test.qday.info/tx/0xa67b38e5779d9a98c542db1b25c051fc010078ebae6f1d04e8b756e5775307c5)

## Clerk's runs (server route `/api/clerk/run`, daily Vercel cron at 02:00 UTC, calldata tag `cleared:clerk`)

| Date (UTC) | Bill | What was in the inbox | Extraction | Book's answer | Transaction |
| --- | --- | --- | --- | --- | --- |
| 29 Nov 2026, 22:0x | NDS-0142 | Unchanged invoice | live model (Gemini) | Matches an approved bill: paid 0.25 tUSD8 | [0x90a3ff27…ae75](https://explorer-test.qday.info/tx/0x90a3ff2763f4e8f6d33fb5d308e516f5b999a7b94fcb86af15df128e9098ae75) |

