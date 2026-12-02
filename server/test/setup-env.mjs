// Loaded before every test (package.json "test"): no test reads the real private client records on this Mac. A test
// that adds clients points CHIP_CLIENTS_DIR at its own temporary folder. Not a test.
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.CHIP_CLIENTS_DIR ||= join(tmpdir(), 'chip-test-no-clients');
