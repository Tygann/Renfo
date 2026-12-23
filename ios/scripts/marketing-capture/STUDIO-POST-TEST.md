# Private Apple-native post-test export

The existing local evidence.py CLI is a wrapper around the same native exporter staged in ci_scripts. The post-test hook is restricted to the five exact private manual matrix workflows on the capture branch, the Renfo test-only scheme, an explicitly enabled matching capture profile/appearance, a successful test-without-building action, and the pinned simulator and runtime. Without a private lease for the exact Apple build ID, it does nothing.

Portfolio issues an expiring, create-only archive PUT lease using the existing private transport. The Apple host uses the existing scoped read-only fixture credential to read only its lease, validates the exact source/workflow/product/run/action/fixture and destination, verifies the actual stable host build, exports only expected native screenshots, and emits a digest receipt after successful transfer. The private Portfolio collector must independently verify the corresponding authenticated Apple TEST action log and receipt before accepting and normalizing its archive. No permanent write credentials are supplied to the Apple workflow. A failed result, unexpected image, mismatch, missing or expired lease, or failed transfer does not create an accepted receipt.

Offline checks:
```sh
python3 -m unittest discover -s ios/scripts/marketing-capture -p 'test_*.py'
bash -n ios/ci_scripts/ci_post_xcodebuild.sh
```
The post-test hook and action exporter are test-only; no production build or App Store release is involved.
