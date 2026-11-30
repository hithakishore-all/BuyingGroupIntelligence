# Buying Group Intelligence · common tasks. Run from the repo root.
.PHONY: install offline start test data build slate db engine video

install:   ## install app dependencies
	cd app && npm ci

offline:   ## run the cockpit offline at http://127.0.0.1:3300
	cd app && npm run offline

start:     ## live when DATABASE_URL (Postgres) is set in app/.env, otherwise offline
	cd app && npm start

test:      ## run all tests
	cd app && npm test

data:      ## regenerate seed data (JSON, Salesforce Apex, Postgres seed SQL) and every built file
	python3 data/generate_data.py
	cd app && npm run build

build:     ## rebuild fixtures, the sample sync SQL and the demo page
	cd app && npm run build

slate:     ## print one account's buying group, e.g. make slate KEY=GTM-0001
	cd app && npm run slate -- $(KEY)

db:        ## create the Postgres schema, load the data and build a run (needs app/.env)
	cd app && npm run db:setup -- --app-role

engine:    ## rebuild the buying groups in Postgres
	cd app && npm run engine

video:     ## re-record the captioned walkthrough (needs Playwright + ffmpeg; ORBIT=<GTM Orbit's orbit/ folder> films the real hand-off)
	BGI_ORBIT_DIR=$(ORBIT) python3 scripts/video/record.py
