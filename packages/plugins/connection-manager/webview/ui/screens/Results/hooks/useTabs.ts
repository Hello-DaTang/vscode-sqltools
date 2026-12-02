import { t } from '../../../lib/i18n';
import useResultsContext from './useResultsContext';
import { useCallback, useMemo } from 'react';

export default function useTabs() {
  const { setState, activeTab, resultTabs } = useResultsContext();

  const toggleTab = useCallback((value: number) => setState({ activeTab: value }), [setState, activeTab]);

  const sections = { columns: t('Columns', '字段'), ddl: 'DDL', indexes: t('Indexes', '索引'), keys: t('Keys', '键'), constraints: t('Constraints', '约束') };
  const tabs = useMemo(() => resultTabs.map(r => r.section ? sections[r.section] : r.label || r.query), [resultTabs]);

  return { activeTab, tabs, showTabs: tabs.length > 1, toggleTab };
}
