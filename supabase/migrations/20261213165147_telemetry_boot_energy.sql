set local lock_timeout = '5s';

alter table public.telemetry_readings
  add column boot_id varchar(8) check (boot_id ~ '^[0-9a-f]{8}$'),
  add column session_energy_kwh numeric(14, 6) check (session_energy_kwh >= 0),
  add column phase_relation varchar(24) check (
    phase_relation in ('undetermined', 'near_unity', 'leading_assumed', 'lagging_assumed')
  );
