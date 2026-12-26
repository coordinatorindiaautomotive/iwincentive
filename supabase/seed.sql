-- ============================================================
-- Incentive Master | Initial Seed Data
-- Run AFTER supabase/schema.sql in Supabase SQL Editor
--
-- Default passwords (CHANGE THEM from the Users tab after first login!):
--   ADMIN  -> admin123
--   JAIPUR -> jaipur123
--   SIKAR  -> sikar123
--   ALWAR  -> alwar123
-- ============================================================

INSERT INTO public.app_users (user_id, password_hash, role, display_name, is_active)
VALUES
  (
    'ADMIN',
    'scrypt:40a5ca50baf6962d6d898b7afa39b707:3b41462947c42c3c344a407f8eb7f45bf4c772a7eeeede41259c07ed16da2baa84b6fa9ae4f3628d3a573a7a2399bd008a75132d1c9726a10daf61d2a5d0db7c',
    'admin',
    'Administrator',
    TRUE
  ),
  (
    'JAIPUR',
    'scrypt:9183ebe545010ad5dcf8c1258f6756ad:0ad1e1d8d6069dae5dd94c11350b8c3d5597e2937b5826709d58b14e752068d910c83db7d7757318aae50370873fbabe0c4988066bc231db41fd567093b8c294',
    'branch',
    'Jaipur Branch',
    TRUE
  ),
  (
    'SIKAR',
    'scrypt:a7b47e242e68f4a62038ec69c1111e8c:39cece83cd9e283a021a2a6b68001bfb3dc88ece7e02be42bbf87c15572a386f3ff3dab5e2f137d7c520e2174c2133094af7f2ee9018504cd8466cc1a5a62524',
    'branch',
    'Sikar Branch',
    TRUE
  ),
  (
    'ALWAR',
    'scrypt:d2d2283bd03219e6555eb5bfb929100e:19f54c6542b085db611a5600d9a6bd6d6eb8c7db70e1c6c78e3195cedcc4a55ba16c3047af64161efdcd6ecccee678f61726ef9f94d5d8881cc23049451be380',
    'branch',
    'Alwar Branch',
    TRUE
  )
ON CONFLICT (user_id) DO NOTHING;
