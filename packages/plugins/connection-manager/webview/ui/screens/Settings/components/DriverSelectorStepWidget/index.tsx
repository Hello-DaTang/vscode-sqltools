import { t } from '../../../../lib/i18n';
import React, { useCallback } from 'react';
import Container from '@material-ui/core/Container';
import Grid from '@material-ui/core/Grid';
import Message from '../../../../components/Message';
import { CircularProgress } from '@material-ui/core';
import { DriverItem } from '../../../../components/DriverItem';
import useStep from '../../hooks/useStep';
import { Step } from '../../lib/steps';
import useDriver from '../../hooks/useDriver';
import { IDriver } from '../../interfaces';
import useContextAction from '../../hooks/useContextAction';
import sendMessage from '../../../../lib/messages';
import { UIAction } from '../../actions';
import useLoading from '../../hooks/useLoading';

const DriverSelectorStepWidget = () => {
  const { setState } = useContextAction();
  const { step } = useStep();
  const { installedDrivers, driver: selectedDriver } = useDriver();
  const loading = useLoading();

  const onSelectDriver = useCallback((driver: IDriver) => {
    if (!driver) {
      return setState({ loading: false, driver, formData: {} });
    }
    setState(
      { loading: true, driver, formData: { driver: driver.value } },
      () => {
        sendMessage(UIAction.REQUEST_DRIVER_SCHEMAS, {
          driver: driver.value,
        });
      }
    );
  }, []);

  if (step !== Step.CONNECTION_DRIVER_SELECTOR) return null;

  return (
    <>
      <h5>{t('Select your database driver', '选择数据库驱动')}</h5>
      <hr />
      <Container maxWidth='sm'>
        {installedDrivers.length > 0 && (
          <Grid container spacing={2} autoCapitalize='center'>
            {installedDrivers.map(driver => (
              <DriverItem
                key={driver.value}
                selected={
                  selectedDriver && selectedDriver.value === driver.value
                }
                driver={driver}
                onSelect={() => onSelectDriver(driver)}
              />
            ))}
          </Grid>
        )}
        {!loading && installedDrivers.length === 0 && (
          <Grid
            style={{
              textAlign: 'center',
              height: '400px',
              justifyContent: 'space-evenly',
              flexDirection: 'column',
              display: 'flex',
              boxSizing: 'content-box',
            }}
          >
            <div>
              <Message>
                {t("Couldn't find any installed drivers.", '未找到已安装的驱动。')}
                <p>
                  <a
                    href={`command:workbench.extensions.search?${encodeURIComponent(
                      '"@tag:sqltools-driver"'
                    )}`}
                  >
                    {t('Search VS Code Marketplace', '搜索 VS Code 扩展市场')}
                  </a>
                </p>
              </Message>
            </div>
            <div>
              <CircularProgress size='20px' />
              <p>
                <strong>
                  {t("Don't worry, we are still looking for installed drivers.", '正在查找已安装的驱动。')}
                  <br />
                  {t('Try installing drivers before proceeding.', '请先安装所需驱动。')}
                </strong>
              </p>
            </div>
          </Grid>
        )}
        {!loading && installedDrivers.length > 0 && (
          <Grid
            style={{
              textAlign: 'center',
              height: '120px',
              justifyContent: 'space-evenly',
              flexDirection: 'column',
              display: 'flex',
              boxSizing: 'content-box',
            }}
          >
            <p>
              <a
                href={`command:workbench.extensions.search?${encodeURIComponent(
                  '"@tag:sqltools-driver"'
                )}`}
              >
                {t('Get more drivers', '获取更多驱动')}
              </a>
            </p>
          </Grid>
        )}
      </Container>
    </>
  );
};

export default DriverSelectorStepWidget;
