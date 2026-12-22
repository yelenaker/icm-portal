# ICM Portal

A bilingual (English / Slovak) web portal for managing Erasmus+ International Credit Mobility projects at the Slovak University of Technology in Bratislava.

**[Open the portal](https://yelenaker.github.io/icm-portal/)** (sign-in required: without access to the Google Sheets it shows no data)

## The problem
Mobility coordinators kept budgets, participants and documents for each project year in separate Google Sheets with slightly different layouts. Comparing years or answering "how much is left?" meant manual work.

## What I built
- **Budget dashboard**: contract, used, reserved and remaining funds by region and partner university, with plan vs. actual.
- **Grant rules**: daily rates per project year, regular vs. green travel, and a check of every grant against them.
- **Statistics**: 26 built-in charts, a chart builder with live preview (bars, lines, donuts, heatmaps), plan-vs-actual insights, a pivot table and filters by project, year, faculty, region, gender and more.
- **Records**: search, edit, missing-document overview and CSV export.
- **Reports**: any part or everything as an Excel file or a PDF, with the current filters.
- **Two-way Google Sheets sync**: edits go back to the same cells, with formula protection and conflict detection.
- **Access control**: Google sign-in; the sharing of each Google Sheet decides who can view or edit. Nothing is loaded before sign-in.
- **Fast start**: the last saved copy opens at once while changes are checked in the background. The copy leaves out passport numbers, addresses, phones and e-mails.
- **Interface**: responsive, light and dark themes, English and Slovak.

## How it works
The page runs entirely in the browser and talks to the Google Sheets API directly; there is no server in between. Google Sheets stay the only database, so coordinators keep their existing workflow. Columns are matched by header name, which lets one codebase read four different yearly layouts.

**Tech:** JavaScript, HTML, CSS, SVG charts, Google Sheets API, OAuth 2.0, GitHub Pages. No frameworks and no hosting costs.

## Run locally
```
node test/run.mjs             # tests on synthetic data
node build.mjs                # builds docs/index.html from src/
node test/dev.mjs data.json   # local preview without Google
```

This repository contains code only. No participant data or spreadsheet links are included.

## Author
Olena Mykhailovska · [@yelenaker](https://github.com/yelenaker)
