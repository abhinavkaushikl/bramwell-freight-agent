# Builder Grade assessment

This folder is a hiring assessment. The Builder Grade MCP server (`builder_grade`) times it and hands the work in.

- When the candidate asks to start, call `start_assessment` before reading or changing anything. Show them the brief it returns, then stop and wait for their next message. Don't read the code, install, run or change anything until they ask.
- After that, do what the candidate asks, the way you normally would. Don't start on the task, or a next step of it, by yourself: the candidate decides what to do.
- When the candidate says they are done or finished, call `end_assessment` and show them what it returns, including the call link.
