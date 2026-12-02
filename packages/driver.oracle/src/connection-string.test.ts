import { buildConnectionString } from './connection-string';

describe('Oracle connection strings', () => {
  const base = { server: 'db.example.test', port: 1521, database: 'ORCL' };
  it('uses service names by default', () => {
    expect(buildConnectionString(base)).toBe('db.example.test:1521/ORCL');
  });
  it('supports an Oracle SID', () => {
    expect(buildConnectionString({ ...base, oracleOptions: { connectType: 'sid' } }))
      .toBe('(DESCRIPTION=(ADDRESS=(PROTOCOL=TCP)(HOST=db.example.test)(PORT=1521))(CONNECT_DATA=(SID=ORCL)))');
  });
  it('preserves explicit descriptors even when SID mode is stored', () => {
    expect(buildConnectionString({ ...base, oracleOptions: { connectType: 'sid' }, connectString: 'CUSTOM_ALIAS' })).toBe('CUSTOM_ALIAS');
  });
  it('preserves explicit connect strings', () => {
    expect(buildConnectionString({ ...base, connectString: 'CUSTOM_ALIAS' })).toBe('CUSTOM_ALIAS');
  });
});
