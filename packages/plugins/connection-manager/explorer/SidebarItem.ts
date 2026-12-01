import { ThemeIcon, TreeItemCollapsibleState, commands, TreeItem, Uri, env } from 'vscode';
import SidebarAbstractItem from './SidebarAbstractItem';
import { getIconPaths } from '@sqltools/vscode/icons';
import { MConnectionExplorer, ContextValue } from '@sqltools/types';
import { EXT_NAMESPACE } from '@sqltools/util/constants';
import { SidebarConnection } from '.';

const groupLabels: Record<string, string> = {
  "Schemas": "模式",
  "Tables": "表",
  "Views": "视图",
  "Materialized Views": "物化视图",
  "Columns": "列",
  "Indexes": "索引",
  "Constraints": "约束",
  "Keys": "键",
  "Triggers": "触发器",
  "Functions": "函数",
  "Procedures": "存储过程",
  "Event triggers": "事件触发器",
  "Synonyms": "同义词",
  "Databases": "数据库"
};
function displayLabel(item: MConnectionExplorer.IChildItem) {
  if (env.language.toLowerCase().startsWith('zh') && item.type === ContextValue.RESOURCE_GROUP) {
    return groupLabels[item.label] || item.label;
  }
  return item.label;
}

export default class SidebarItem<T extends MConnectionExplorer.IChildItem = MConnectionExplorer.IChildItem> extends SidebarAbstractItem<SidebarItem> {
  public iconPath: ThemeIcon | { light: Uri, dark: Uri} = ThemeIcon.Folder;
  public value: string;
  public async getChildren() {
    const items: MConnectionExplorer.IChildItem[] = await commands.executeCommand(`${EXT_NAMESPACE}.getChildrenForTreeItem`, {
      conn: this.conn,
      item: this.metadata,
      parent: this.parent && this.parent.metadata || undefined
    });
    if (items.length === 0) {
      return [new TreeItem(env.language.toLowerCase().startsWith('zh') ? '暂无内容' : 'Nothing here') as SidebarItem];
    }
    return items.map(item => new SidebarItem(item, this));
  }

  public contextValue = ContextValue.RESOURCE_GROUP;
  constructor(public metadata: T, public parent: SidebarItem | SidebarConnection) {
    super(displayLabel(metadata), TreeItemCollapsibleState.Collapsed);
    this.conn = this.parent.conn;
    this.description = this.metadata ? this.metadata.detail || null : null;
    this.value = metadata.label;
    metadata.snippet && (this.snippet = metadata.snippet);
    if (metadata.type) {
      this.contextValue = metadata.type;
      if (metadata.type && metadata.iconId) {
        this.iconPath =  new ThemeIcon(metadata.iconId);
      } else if (metadata.type && metadata.iconName) {
        this.iconPath =  getIconPaths(metadata.iconName);
      } else {
        this.iconPath = getIconPaths(metadata.type.replace('connection.', ''));
      }
    }
    if (metadata.childType === ContextValue.NO_CHILD) {
      this.collapsibleState = TreeItemCollapsibleState.None;
    }
  }
}
