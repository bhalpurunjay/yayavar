//! Yayavar's rules, free of OS calls and I/O: the keep-awake policy, the engine that runs it against
//! the ports the platform implements, and agents' keep-awake leases.

#![forbid(unsafe_code)]

pub mod engine;
pub mod lease;
pub mod policy;
pub mod ports;
pub mod state;
