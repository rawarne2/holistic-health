// Pin the time zone for every mobile test run, so date tests (such as stepping across a
// DST change in src/lib/day.test.ts) mean the same thing on any machine or CI runner.
// Jest workers start after global setup and inherit this environment.
module.exports = () => {
  process.env.TZ = 'America/New_York';
};
