export interface OracleConnectOptions {
  connectString?: string;
  server?: string;
  port?: number;
  database?: string;
  oracleOptions?: { connectType?: 'serviceName' | 'sid' };
}

export function buildConnectionString(options: OracleConnectOptions): string {
  if (options.connectString) return options.connectString;
  if (!options.server || !options.port) return options.database;
  if (options.oracleOptions?.connectType === 'sid') {
    return `(DESCRIPTION=(ADDRESS=(PROTOCOL=TCP)(HOST=${options.server})(PORT=${options.port}))(CONNECT_DATA=(SID=${options.database})))`;
  }
  return `${options.server}:${options.port}/${options.database}`;
}
