# Review 2 deploy checkpoint

- Commit: 6a87363 (10 functional fixes, no migration; ledger stays 51).
- Deploy stamp: 20261202-131517, via deploy/update.sh (backup, gate, smoke passed).
- Rollback: `sudo bash /opt/dar/deploy/rollback.sh 20261202-131517`.
- Row counts before and after are equal; journals clean; health and public pages 200.
- Open owner decisions: future-dated expenses, zero-amount charges, locked payroll month and trash.
