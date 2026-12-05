alter table public.devices
  add column current_limit_ma integer,
  add column current_limit_revision integer not null default 0,
  add constraint device_current_limit_valid check (
    (current_limit_ma is null and current_limit_revision = 0) or
    (current_limit_ma is not null and current_limit_ma between 20 and rated_current_a * 1000
      and current_limit_revision > 0)
  );

-- Keep revision changes on the authenticated API path.
revoke insert, update on public.devices from authenticated;
grant insert (id, hardware_id, home_id, room_id, name, type, icon, firmware_version,
  rated_current_a, lifecycle_status, created_at, updated_at),
  update (id, hardware_id, home_id, room_id, name, type, icon, firmware_version,
  rated_current_a, lifecycle_status, created_at, updated_at) on public.devices to authenticated;

alter table public.device_states
  add column applied_limit_revision integer check (applied_limit_revision >= 0),
  add column current_limit_status text check (
    current_limit_status in ('READY', 'OVERCURRENT', 'METER_UNAVAILABLE', 'STORAGE_ERROR')
  );
