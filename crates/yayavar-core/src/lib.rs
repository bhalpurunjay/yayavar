//! Yayavar's rules, free of OS calls and I/O: the keep-awake policy and the engine that runs it
//! against the ports the platform implements.

#![forbid(unsafe_code)]

pub mod engine;
pub mod policy;
pub mod ports;
pub mod state;
