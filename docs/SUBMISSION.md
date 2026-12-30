# Submission text

**Code:** https://github.com/Emediong-Etuk/failtrace
**Demo video:** https://youtu.be/xrdNi4uhSEk
**Technical walkthrough:** https://youtu.be/rfFYF9HQy5E
**Live app:** https://failtrace.fly.dev

**Description**

FailTrace is an agent on a Fly Sprite that picks up failed GitHub Actions runs, reproduces them in a second, locked-down Sprite, and tests a small fix before asking you to approve a draft pull request. It remembers every confirmed fix in Pinecone, so when the same failure comes back it starts from what worked.

**Social post**

CI broke. My agent reproduced it in an isolated @flydotio Sprite, found the cause in 16 seconds, tested a one-line fix and waited for my OK before opening the draft PR.

Then the same bug came back in different code, and it remembered.

FailTrace, for Hack-mas: https://failtrace.fly.dev
