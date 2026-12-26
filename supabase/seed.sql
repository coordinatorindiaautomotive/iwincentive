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

-- Optional sample ledger rows (delete or skip if uploading real Excel sheet right away)
INSERT INTO public.ledger_rows
  (month, month_key, party_code, party_name, sale_value, slab, disc_amt, incentive, transfer_amt, status, paid_date, holder_name, ac_no, ifsc, updated_by)
VALUES
  ('Jan 2026', 202601, 'WRJ0105277', 'ANGIRA MOTORS', 40574, 4.00, 0, 1623, 1298, 'Success', '01-04-2026', 'SATYANARAYAN JANGID', '38260100009165', 'HDFC0000054', 'ADMIN'),
  ('Feb 2026', 202602, 'WRJ0105277', 'ANGIRA MOTORS', 33559, 3.00, 0, 1007, 805,  'Success', '03-05-2026', 'SATYANARAYAN JANGID', '38260100009165', 'HDFC0000054', 'ADMIN'),
  ('Mar 2026', 202603, 'WRJ0105277', 'ANGIRA MOTORS', 49264, 4.00, 0, 1971, 1576, 'Success', '06-10-2026', 'SATYANARAYAN JANGID', '38260100009165', 'HDFC0000054', 'ADMIN'),
  ('Apr 2026', 202604, 'WRJ0105277', 'ANGIRA MOTORS', 24941, 0.00, 0, 0,    0,    '-',       '-',          '-',                   '-',              'HDFC0000054', 'ADMIN'),
  ('May 2026', 202605, 'WRJ0105277', 'ANGIRA MOTORS', 59525, 4.00, 0, 2381, 1904, 'Success', '08-01-2026', 'SATYANARAYAN JANGID', '38260100009165', 'HDFC0000054', 'ADMIN'),
  ('Jun 2026', 202606, 'WRJ0105277', 'ANGIRA MOTORS', 30415, 3.00, 0, 912,  729,  'Success', '15-09-2026', 'SATYANARAYAN JANGID', '38260100009165', 'HDFC0000054', 'ADMIN'),
  ('Jul 2026', 202607, 'WRJ0105277', 'ANGIRA MOTORS', 28030, 0.00, 0, 0,    0,    '-',       '-',          '-',                   '-',              'HDFC0000054', 'ADMIN'),
  ('Aug 2026', 202608, 'WRJ0105277', 'ANGIRA MOTORS', 14038, 0.00, 0, 0,    0,    '-',       '-',          '-',                   '-',              'HDFC0000054', 'ADMIN'),
  ('Sep 2026', 202609, 'WRJ0105277', 'ANGIRA MOTORS', 26506, 0.00, 0, 0,    0,    '-',       '-',          '-',                   '-',              'HDFC0000054', 'ADMIN')
ON CONFLICT (party_code, month) DO NOTHING;

INSERT INTO public.bank_accounts (party_code, holder_name, ac_no, ifsc, branch_info, updated_by)
VALUES
  ('WRJ0105277', 'SATYANARAYAN JANGID', '38260100009165', 'HDFC0000054', '', 'ADMIN')
ON CONFLICT (party_code) DO NOTHING;
