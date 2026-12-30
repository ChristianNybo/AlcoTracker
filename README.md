# AlcoTracker

Phone web app for logging drinks and estimating when your blood alcohol is under the Danish driving limit.

**Open it:** https://christiannybo.github.io/AlcoTracker/

To install it, open the page on your phone and choose "Add to Home Screen". It then works offline. Your details and drinks are stored only in that browser.

## The estimate

Widmark's formula, simulated minute by minute (`model.js`). Two cases are calculated:

| | Burn-off | Body water | Absorption |
|---|---|---|---|
| Cautious (headline number and time) | 0.10 ‰/hour | 10% less | 10 min |
| Typical | 0.15 ‰/hour | normal | 30 min |

- Body water factor is 0.68 (male) or 0.55 (female). If height and age are given, Watson's body water formula is used when it gives a lower value.
- One unit (genstand) is 12 g alcohol.
- The limit is 0.5 ‰, or 0.2 ‰ in the first three years with a licence.

It is an estimate, not a measurement, and can't prove that anyone is fit to drive.

## Development

No build step or dependencies.

    npm start   # http://localhost:8000
    npm test

Pushing to `main` runs the tests and publishes to GitHub Pages (`.github/workflows/deploy.yml`).
