import { t } from '../../../../lib/i18n';
import React from 'react';
import Syntax from '../../../../components/Syntax';
import Button from '../../../../components/Button';
import DriverIcon from '../../../../components/DriverIcon';
import useDriver from '../../hooks/useDriver';
import useStep from '../../hooks/useStep';
import { Step } from '../../lib/steps';
import useContextAction from '../../hooks/useContextAction';
import useResponseMessages from '../../hooks/useResponseMessages';
import useFormData from '../../hooks/useFormData';

const ConnectionCreatedStepWidget = () => {
  const { driver } = useDriver();
  const { step } = useStep();
  const { externalMessage } = useResponseMessages();
  const { id, ...connSettings } = useFormData();
  const { reset } = useContextAction();

  if (step !== Step.CONNECTION_SAVED) return null;

  return (
    <>
      <h5>{t('Review connection details', '检查连接详情')}</h5>
      <hr />
      <DriverIcon driver={driver} />
      <div style={{ minHeight: '150px' }}>
        <h4>{externalMessage}</h4>
        <details open>
          <summary>{t('Review JSON Syntax', '查看 JSON 配置')}</summary>
          <Syntax
            code={connSettings}
            language='json'
            width='calc(100% - 100px)'
          />
        </details>
        <div style={{ paddingTop: '50px' }}>
          <Button
            a
            onClick={reset}
            bg='var(--vscode-list-highlightForeground)'
            href={encodeURI(
              `command:${
                process.env.EXT_NAMESPACE || 'sqltools'
              }.selectConnection?${JSON.stringify(id)}`
            )}
          >
            {t('Connect Now', '立即连接')}
          </Button>
          <Button
            a
            onClick={reset}
            bg='var(--vscode-editorError-foreground)'
            float='right'
            href={encodeURI(
              `command:${
                process.env.EXT_NAMESPACE || 'sqltools'
              }.deleteConnection?${JSON.stringify(id)}`
            )}
          >
            {t('Delete', '删除')} {connSettings.name}
          </Button>
          <Button onClick={reset} float='right'>
            {t('Create Another', '新增其他连接')}
          </Button>
        </div>
      </div>
    </>
  );
};

export default ConnectionCreatedStepWidget;
