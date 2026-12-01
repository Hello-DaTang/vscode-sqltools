import queries from './queries';
import { ContextValue, NSDatabase } from '@sqltools/types';

const schema = { label: 'APP', schema: 'APP', type: ContextValue.SCHEMA } as NSDatabase.ISchema;
const table = { label: 'ORDERS', schema: 'APP', type: ContextValue.TABLE } as NSDatabase.ITable;

describe('Oracle dictionary queries', () => {
  it('uses SYS-qualified dictionary views and scopes schema browsing', () => {
    expect(queries.fetchSchemas()).toContain('SYS.ALL_USERS');
    expect(queries.fetchTables(schema)).toContain("t.owner = 'APP'");
    expect(queries.fetchTables(schema)).toContain('SYS.ALL_TABLES');
    expect(queries.fetchViews(schema)).toContain('SYS.ALL_VIEWS');
    expect(queries.fetchViews(schema)).toContain("t.owner = 'APP'");
    expect(queries.fetchColumns(table)).toContain('SYS.ALL_TAB_COLUMNS');
    expect(queries.fetchColumns(table)).toContain("t.owner = 'APP'");
    expect(queries.describeTable(table)).toContain("t.owner = 'APP'");
  });
  it('qualifies business tables in generated previews without rewriting user queries', () => {
    expect(queries.fetchRecords({ table, offset: 0, limit: 20 })).toContain('"APP"."ORDERS"');
    expect(queries.countRecords({ table })).toContain('"APP"."ORDERS"');
  });
  it('escapes metadata strings and completion search input', () => {
    expect(queries.fetchColumns({ ...table, label: "O'RDERS" })).toContain("'O''RDERS'");
    expect(queries.searchTables({ search: "O'R" })).toContain("'o''r%'");
    expect(queries.searchColumns({ search: '', tables: [table] })).toContain("LOWER(t.owner) = 'app'");
  });
});
