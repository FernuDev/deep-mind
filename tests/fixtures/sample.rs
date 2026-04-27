use crate::config::Config;
use crate::utils::helper;

pub fn process(input: &str) -> String {
    input.to_string()
}

fn internal_fn() {}

pub struct Pipeline {
    pub name: String,
}

pub enum Status {
    Active,
    Inactive,
}

pub trait Processor {
    fn run(&self);
}
