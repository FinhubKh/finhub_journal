-- One more user on top of the tiers stubs (u1, u2, admin): u3 gets a hand-set plan with no end date.
insert into auth.users values ('00000000-0000-0000-0000-000000000003');
insert into public.profiles (id, email, role) values ('00000000-0000-0000-0000-000000000003', 'c@x', 'user');
