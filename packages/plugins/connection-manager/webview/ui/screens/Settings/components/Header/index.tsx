import { t } from '../../../../lib/i18n';
import React from 'react';
import { lastStep } from '../../lib/steps';
import style from './style.m.scss';
import useStep from '../../hooks/useStep';

const Header = () => {
  const { step, next, prev } = useStep();
  return (
    <h3 className={style.header}>
      {t('Connection Assistant', '连接助手')}
      <small>
        {prev && <a tabIndex={0} onClick={prev} onKeyPress={prev}>{'<'}</a>}
        {t('Step', '步骤')} {step}/{lastStep}
        {next && <a tabIndex={0} onClick={next} onKeyPress={next}>{'>'}</a>}
      </small>
    </h3>
  );
};

export default Header;
