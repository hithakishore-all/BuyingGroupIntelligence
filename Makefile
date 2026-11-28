# Buying Group Intelligence · common tasks. Run from the repo root.
.PHONY: install offline start test data build slate

install:   ## install app dependencies
	cd app && npm ci

offline:   ## run the cockpit offline at http://127.0.0.1:3300
	cd app && npm run offline

start:     ## live when Snowflake is configured in app/.env, otherwise offline
	cd app && npm start

test:      ## run all tests
	cd app && npm test

data:      ## regenerate seed data (JSON, Salesforce Apex, Snowflake seed SQL) and every built file
	python3 data/generate_data.py
	cd app && npm run build

build:     ## rebuild fixtures, the Snowflake procedure, the sample sync SQL and the demo page
	cd app && npm run build

slate:     ## print one account's buying group, e.g. make slate KEY=GTM-0001
	cd app && npm run slate -- $(KEY)
