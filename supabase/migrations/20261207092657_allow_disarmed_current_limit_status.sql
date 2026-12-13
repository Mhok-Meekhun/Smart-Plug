alter table public.device_states
  drop constraint device_states_current_limit_status_check,
  add constraint device_states_current_limit_status_check check (
    current_limit_status in ('READY', 'OVERCURRENT', 'METER_UNAVAILABLE', 'STORAGE_ERROR', 'DISARMED')
  );
