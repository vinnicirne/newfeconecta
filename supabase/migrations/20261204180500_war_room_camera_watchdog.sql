BEGIN;

-- A deployment configures these values in the Vault and in the app before enabling camera video.
-- The job only calls the app while there is an expired grant to revoke.
DO $$
DECLARE
  watchdog_job bigint;
BEGIN
  IF to_regnamespace('cron') IS NOT NULL AND to_regnamespace('net') IS NOT NULL
    AND to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
    watchdog_job := cron.schedule('feconecta-war-room-camera-expiry', '5 seconds', $job$
      SELECT net.http_post(
        url := endpoint.decrypted_secret,
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || token.decrypted_secret,
          'Content-Type', 'application/json'
        ),
        timeout_milliseconds := 4000
      )
      FROM vault.decrypted_secrets AS endpoint
      CROSS JOIN vault.decrypted_secrets AS token
      WHERE endpoint.name = 'war_room_camera_watchdog_url'
        AND token.name = 'war_room_camera_watchdog_secret'
        AND EXISTS (
          SELECT 1 FROM public.war_room_camera_budget WHERE expires_at <= clock_timestamp()
        )
    $job$);
    PERFORM cron.alter_job(watchdog_job, active := false);
  END IF;
END;
$$;
COMMIT;
