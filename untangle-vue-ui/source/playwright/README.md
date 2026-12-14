# NGFW Playwright pilot

This is an appliance-local Playwright harness for the first NGFW Interfaces-screen check. It is intentionally separate from the Vue application dependencies.

## Run

    yarn install
    yarn playwright install chromium

    NGFW_UI_URL='https://<NGFW_UI_HOST>/console/' \\
    NGFW_USERNAME='<USER>' \\
    NGFW_PASSWORD='<REDACTED_SECRET>' \\
    yarn test:interfaces

For the read-only Reports smoke and data-validation tests:

    NGFW_UI_URL='https://<NGFW_UI_HOST>/console/' \\
    NGFW_USERNAME='<USER>' \\
    NGFW_PASSWORD='<REDACTED_SECRET>' \\
    yarn test:reports

The chart and event presentation tests require controlled reports that contain
data for the selected time range. Set each variable to the report's exact,
unique title:

    NGFW_REPORT_PIE_GRAPH='<PIE_GRAPH title>' \\
    NGFW_REPORT_TEXT='<TEXT title>' \\
    NGFW_REPORT_TIME_GRAPH='<TIME_GRAPH title>' \\
    NGFW_REPORT_TIME_GRAPH_DYNAMIC='<TIME_GRAPH_DYNAMIC title>' \\
    NGFW_REPORT_EVENT_LIST='<EVENT_LIST title>' \\
    yarn test:reports-data-validation

The Reports batch can also be run by lane with `yarn test:reports-smoke`,
`yarn test:reports-data-validation`, or `yarn test:reports-validation`.

The standalone Ext-compatible `context=REPORTS` behavior has a separate,
read-only lane covering its RPC endpoint, manager initialization, permission
gates, route persistence, timezone, conditions, CSV export, iframe messaging,
and chart-only entry point:

    NGFW_REPORTS_CONTEXT_URL='http://<NGFW_HOST>/reports/' \\
    NGFW_USERNAME='<USER>' \\
    NGFW_PASSWORD='<REDACTED_SECRET>' \\
    yarn test:reports-context

The state-changing create/copy coverage is opt-in. It copies each controlled
fixture to a unique `pw-ngfw16122-*` report, verifies read-back, and deletes
only that copy in `finally`:

    yarn test:reports-crud

The SQL-condition persistence case also requires a column and compatible value
for the controlled TEXT report's data table:

    NGFW_REPORT_SQL_COLUMN='<column id>' \\
    NGFW_REPORT_SQL_VALUE='<compatible value>' \\
    yarn test:reports-crud

`yarn test:reports-all` runs the Admin Reports lanes, including the
state-changing CRUD lane. Run `yarn test:reports-context` separately because
it targets the standalone `/reports/` portal and uses its own authentication
realm and base URL.

To run that command repeatedly without prefixing every runtime value, create
`playwright/.env.ngfw.local`. The Playwright config loads this ignored local
file automatically, while explicitly exported shell or CI values take
precedence:

    NGFW_UI_URL='https://<NGFW_UI_HOST>/console/'
    NGFW_REPORTS_CONTEXT_URL='https://<NGFW_HOST>/reports/'
    NGFW_USERNAME='<USER>'
    NGFW_PASSWORD='<REDACTED_SECRET>'
    NGFW_REPORT_TEXT='<TEXT title>'
    NGFW_REPORT_PIE_GRAPH='<PIE_GRAPH title>'
    NGFW_REPORT_TIME_GRAPH='<TIME_GRAPH title>'
    NGFW_REPORT_TIME_GRAPH_DYNAMIC='<TIME_GRAPH_DYNAMIC title>'
    NGFW_REPORT_EVENT_LIST='<EVENT_LIST title>'
    NGFW_REPORT_SQL_COLUMN='<column id>'
    NGFW_REPORT_SQL_VALUE='<compatible value>'

Then run:

    yarn test:reports-all

Set `NGFW_ENV_FILE` to load the same format from another local path. Do not
commit credentials or appliance-specific fixture values.

For the state-changing VLAN CRUD test, use the opt-in CRUD project:

    NGFW_UI_URL='https://<NGFW_UI_HOST>/console/' \\
    NGFW_USERNAME='<USER>' \\
    NGFW_PASSWORD='<REDACTED_SECRET>' \\
    yarn test:interfaces-crud

NGFW_UI_URL must point to the reachable appliance or development UI, including its actual protocol, host, port, and `/console/` base path. The setup project logs in through the appliance UI and stores the browser session in .auth/admin.json; each feature project then reuses that state.

Use NGFW_STORAGE_STATE to place the generated storage state elsewhere. Do not commit credentials or storage-state files.
