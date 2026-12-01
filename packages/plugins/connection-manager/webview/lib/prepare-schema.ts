import { env } from 'vscode';
import { FormProps } from '@rjsf/core';
import { IConnection } from '@sqltools/types';
import uniq from 'lodash/uniq';

const zhLabels: Record<string, string> = {
  "Connection name": "连接名称",
  "Connection group": "连接分组",
  "driver": "驱动",
  "Show records default limit": "默认预览行数",
  "Database": "数据库",
  "Database file": "数据库文件",
  "Username": "用户名",
  "Password mode": "密码方式",
  "Use password": "密码方式",
  "SQLTools Driver Credentials": "SQLTools 凭据管理",
  "Ask on connect": "连接时询问",
  "Use empty password": "使用空密码",
  "Save as plaintext in settings": "以明文保存到设置",
  "Save password": "保存密码",
  "IAM database authentication": "IAM 数据库认证",
  "Password": "密码",
  "Connect using": "连接方式",
  "Server and Port": "服务器和端口",
  "Socket File": "套接字文件",
  "Connection String": "连接字符串",
  "MySQL driver specific options": "MySQL 驱动选项",
  "node-pg driver specific options": "PostgreSQL 驱动选项",
  "MSSQL Tedious driver specific options": "SQL Server 驱动选项",
  "Authentication Protocol": "认证协议",
  "SSL Options (node.TLSSocket)": "SSL 选项（node.TLSSocket）",
  "Enabled": "启用",
  "Disabled": "禁用",
  "Certificate Authority (CA) Certificate File": "CA 证书文件",
  "Server Public Key Certificate File": "服务器公钥证书文件",
  "Server Private Key Certificate File": "服务器私钥文件",
  "Certificate Revocation Lists File": "证书吊销列表文件",
  "Connection Timeout": "连接超时",
  "Over SSH": "通过 SSH",
  "Server Address": "服务器地址",
  "Port": "端口",
  "Socket file path": "套接字文件路径",
  "IAM Database Authentication Options": "IAM 数据库认证选项",
  "AWS Region": "AWS 区域",
  "AWS Profile": "AWS 配置文件",
  "SSH Connection Options": "SSH 连接选项",
  "Private Key File Path": "私钥文件路径",
  "Passphrase of Private Key": "私钥口令"
};
function localizeSchema(value: any): any {
  if (Array.isArray(value)) return value.map(localizeSchema);
  if (!value || typeof value !== 'object') return value;
  const copy = Object.fromEntries(Object.entries(value).map(([key, child]) => [key, localizeSchema(child)]));
  if (typeof copy.title === 'string') copy.title = zhLabels[copy.title] || copy.title;
  if (Array.isArray(copy.enumNames)) copy.enumNames = copy.enumNames.map(label => zhLabels[label] || label);
  else if (Array.isArray(copy.enum) && copy.enum.some(label => typeof label === 'string' && zhLabels[label])) {
    copy.enumNames = copy.enum.map(label => typeof label === 'string' ? zhLabels[label] || label : String(label));
  }
  return copy;
}

export default function prepareSchema(
  schema: FormProps<IConnection>['schema'],
  uiSchema: FormProps<IConnection>['uiSchema'] = {}
): {
  schema: FormProps<IConnection>['schema'];
  uiSchema: FormProps<IConnection>['uiSchema'];
} {
  const combinedSchema: FormProps<IConnection>['schema'] = {
    $schema: 'http://json-schema.org/draft-07/schema#',
    type: 'object',
    ...schema,
    properties: {
      name: {
        type: 'string',
        title: 'Connection name',
      },
      group: {
        type: 'string',
        title: 'Connection group',
      },
      driver: { title: 'driver', type: 'string' },
      ...(schema.properties || {}),
      previewLimit: {
        default: 50,
        type: 'number',
        title: 'Show records default limit',
      },
    },
    required: ['name', 'driver', ...(schema.required || [])],
  };

  const uiCombinedSchema: FormProps<IConnection>['uiSchema'] = {
    name: { 'ui:autofocus': true },
    driver: { 'ui:widget': 'hidden' },
    ...uiSchema,
    'ui:order': uniq(['name', 'group', ...(uiSchema['ui:order'] || []), '*']),
  };

  return {
    schema: env.language.toLowerCase().startsWith('zh') ? localizeSchema(combinedSchema) : combinedSchema,
    uiSchema: uiCombinedSchema
  }
}