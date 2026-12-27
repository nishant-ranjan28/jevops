/** npm run backtest -- owner/repo [count]. See src/lib/github/backtest.ts. */
import { backtest } from '../src/lib/github/backtest';

const [repo = '', count = '10'] = process.argv.slice(2);
backtest(repo, Number(count), (line) => console.error(line)).then(
  (report) => console.log(report),
  (error: unknown) => {
    console.error((error as Error).message);
    process.exitCode = 1;
  },
);
