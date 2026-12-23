#!/usr/bin/env node
// Điểm thực thi của lệnh `kiem-tra`.

import { main } from '../src/cli.js';

main().then(
  (code) => {
    process.exitCode = typeof code === 'number' ? code : 0;
  },
  (error) => {
    process.stderr.write(`Lỗi không mong đợi: ${error && error.stack ? error.stack : error}\n`);
    process.exitCode = 1;
  },
);
