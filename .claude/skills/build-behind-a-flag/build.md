# Build

This step is yours. It is the part of the skill that writes code, so replace this file with how your own builder works: your agent, your conventions, your test and review steps. The steps around it, which decide the flag and run the gate, stay as they are.

Whatever replaces it has to keep three things, because the gate checks them next:

- **New behaviour only behind the flag.** It is reached only through a check of the flag, written as the project's **flag check**.
- **The flag-off path untouched.** With the flag off, the application behaves exactly as before.
- **A test for each path, and passing checks.**

## What to do

1. **Write the change.** Leave the flag-off path as the existing code. Put one check at the narrowest place where old and new behaviour part; if the code you change is already reachable only through a check of this flag, add no check. A new route is protected only if it answers as before when the flag is off. With the flag `none`, make the change and alter nothing a caller can observe; if it turns out to need that, the flag decision was wrong, so decide the flag again before going on.
2. **Test both paths.** Flag off gives the same result as before this change, flag on gives the new one. Set flags the way **flags in tests** says. With the flag `none` there are no paths to test.
3. **Run the checks.** Run the project's **checks** and fix what fails.
