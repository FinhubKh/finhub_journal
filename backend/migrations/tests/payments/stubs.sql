-- One more user on top of the tiers stubs (u1, u2, admin): u3 gets a hand-set plan with no end date.
insert into auth.users values ('00000000-0000-0000-0000-000000000003');
-- u4..u12 each exercise one rule on rows that checks.sql sets up directly.
insert into auth.users select ('00000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid from generate_series(4, 12) n;
insert into public.profiles (id, email, role) values ('00000000-0000-0000-0000-000000000003', 'c@x', 'user');
