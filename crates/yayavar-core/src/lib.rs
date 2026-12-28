//! Yayavar's rules, free of OS calls and I/O: the keep-awake policy, the engine that runs it against
//! the ports the platform implements, agents' keep-awake leases and guide search.

#![forbid(unsafe_code)]

pub mod engine;
pub mod guide;
pub mod lease;
pub mod policy;
pub mod ports;
pub mod state;
