import schema from '../connection.schema.json';
import zh from '../connection.schema.zh-cn.json';

describe('Oracle connection form', () => {
  it('offers service name, SID and custom descriptor as distinct modes', () => {
    expect(schema.properties.connectionMethod.enum).toEqual(['Server and Port', 'SID', 'Connection String']);
    const sid = schema.dependencies.connectionMethod.oneOf.find(branch => branch.properties.connectionMethod.enum[0] === 'SID');
    expect(sid.properties.database.title).toBe('SID');
    expect(sid.required).toEqual(expect.arrayContaining(['server', 'port', 'database', 'username']));
  });
  it('does not translate stored enum values', () => {
    expect(zh.properties.connectionMethod.enum).toEqual(schema.properties.connectionMethod.enum);
    expect(zh.definitions.usePassword.enum).toEqual(schema.definitions.usePassword.enum);
    expect(zh.properties.connectionMethod.enumNames).toContain('SID（主机和端口）');
  });
});
