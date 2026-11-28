-- Buying Group Intelligence · 01 setup: role, warehouse, database and schema.
-- Run as ACCOUNTADMIN (or a role that can create roles, warehouses and databases). Safe to re-run.
USE ROLE ACCOUNTADMIN;

CREATE ROLE IF NOT EXISTS BGI_ADMIN COMMENT = 'Owns Buying Group Intelligence objects';
SET MY_USER = CURRENT_USER();
GRANT ROLE BGI_ADMIN TO USER IDENTIFIER($MY_USER);
GRANT ROLE BGI_ADMIN TO ROLE SYSADMIN;

CREATE WAREHOUSE IF NOT EXISTS BGI_WH
  WAREHOUSE_SIZE = 'XSMALL' AUTO_SUSPEND = 60 AUTO_RESUME = TRUE INITIALLY_SUSPENDED = TRUE
  COMMENT = 'Buying Group Intelligence runs and app queries';
GRANT USAGE, OPERATE ON WAREHOUSE BGI_WH TO ROLE BGI_ADMIN;

CREATE DATABASE IF NOT EXISTS BUYING_GROUP_INTEL COMMENT = 'Buying Group Intelligence: buying-group coverage inside GTM Orbit (fictional demo data)';
GRANT OWNERSHIP ON DATABASE BUYING_GROUP_INTEL TO ROLE BGI_ADMIN COPY CURRENT GRANTS;

USE ROLE BGI_ADMIN;
CREATE SCHEMA IF NOT EXISTS BUYING_GROUP_INTEL.CORE COMMENT = 'Inputs, runs, seller decisions, hand-offs and audit';

-- Cortex is optional. Scripted mode needs no AI functions (trial accounts block them); cortex mode needs this grant.
USE ROLE ACCOUNTADMIN;
GRANT DATABASE ROLE SNOWFLAKE.CORTEX_USER TO ROLE BGI_ADMIN;
