# Contributing

By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems as [SECURITY.md](SECURITY.md)
says, never in an issue.

## A change to the specification

Open an issue first and say what you want to do that the format doesn't allow, with an example. A rule changes for everybody
who reads or writes files, so the reason counts more than the wording.

- A rule has a number, such as `ZIP-3`, and says who has to follow it. A number is never used again for something else.
- A new or changed rule comes with a test: a file that follows it and one that doesn't.
- What changes for existing files goes into [CHANGELOG.md](CHANGELOG.md). After 1.0, a file that was right stays right.
- Two independent programs have to support an addition before it joins the core
  ([versions and additions](spec/versions.md)). Until then it has a prefix of its own.
- Such a change stays open for 14 days, so that people who build with the format can answer.

## A change to the code

A fix comes with a test that fails without it. `npm test` runs the checks. Tests use made-up works and names. Say where
code, pictures or sound that you didn't make come from, and under which license.

## Sign your work

Your contribution is licensed under the [Apache License 2.0](LICENSE), like the rest. Add a `Signed-off-by` line to each commit
(`git commit -s`): it says that you may give us the change under that license, in the words of the
[Developer Certificate of Origin](https://developercertificate.org/). There is no other agreement to sign.
