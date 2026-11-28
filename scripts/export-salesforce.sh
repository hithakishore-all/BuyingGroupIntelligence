#!/usr/bin/env bash
# Exports the Buying Group Intelligence demo accounts and contacts from your Salesforce org (needs the Salesforce CLI, `sf`).
# Usage: scripts/export-salesforce.sh <org-alias>
set -euo pipefail
ALIAS="${1:-bgi}"
cd "$(dirname "$0")/.."
mkdir -p salesforce/exports
sf data query --target-org "$ALIAS" --json \
  --query "SELECT Id, AccountNumber, Name FROM Account WHERE Site = 'Buying Group Intelligence demo' ORDER BY AccountNumber" \
  > salesforce/exports/accounts.json
sf data query --target-org "$ALIAS" --json \
  --query "SELECT Id, Description FROM Contact WHERE Account.Site = 'Buying Group Intelligence demo'" \
  > salesforce/exports/contacts.json
node -e "const a=require('./salesforce/exports/accounts.json').result.totalSize,c=require('./salesforce/exports/contacts.json').result.totalSize;console.log('Exported '+a+' accounts and '+c+' contacts to salesforce/exports/')"
echo "Next: cd app && npm run sync-sql"
