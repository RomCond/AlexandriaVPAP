# Alexandria

A record and CD catalog in plain HTML, CSS and JavaScript, with no build step. `README.md` describes every feature and how to run the tests. A merge to `main` goes live.

## Every change people can notice goes in the change log

People who use the app give feedback on what's new, so they need to know what changed. When a pull request changes something they can see or do, add it to `js/changelog.js` in that same pull request, and set the same version in `package.json`. "Versions and the change log" in `README.md` has the steps.

- A feature or a big change raises the middle number, like 1.9.0 to 1.10.0. Write for someone who has never seen the code: what it does and where to find it. The app asks people to look at these.
- A small fix or touch-up raises the last number, like 1.10.0 to 1.10.1. Keep it to a few words with no details, like "Small bug fix".
- Another pull request may take the same version number first. Before merging, bring in `main` and move yours to the next number, with the day it goes live.
- A change nobody would notice needs no entry.
