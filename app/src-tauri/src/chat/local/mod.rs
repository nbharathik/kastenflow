//! Models that run on the person's own computer or network: what their
//! server says of them (`ask`), what is remembered of it (`facts`), the way
//! Ollama is told how much a model may read (`ollama`), and the AIs already
//! on this computer (`found`, `start`).

pub mod ask;
pub mod facts;
pub mod found;
pub mod ollama;
pub mod start;
