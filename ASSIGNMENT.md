# Build Bramwell Freight's booking agent and dispatcher screen

## The product

Bramwell Freight moves goods by truck across the Netherlands, Germany, Belgium, France and Sweden. Customers send booking requests by email. Every morning, dispatchers check each email against company rules and type valid bookings into RouteGrid, Bramwell's transport management system.

Bramwell wants to replace that manual work with an AI booking agent and a simple screen that dispatchers can trust. Your folder has the files Bramwell's team sent us, with no starter code: kickoff notes, their dispatch procedure, the RouteGrid API docs, customer accounts, existing bookings and nine emails from one morning. `README.md` explains how they fit together.

## Your assignment

**Time:** This task is sized so you can build a solid first version in about 60 to 90 minutes. We give you up to 3 hours on the clock so you do not have to rush setup, thinking or testing. Hand in as soon as you are happy with your work. The short video walkthrough (about 5 minutes) comes after you hand in and does not count toward your build time.

Hannah Lind, Head of Dispatch at Bramwell Freight, wants her team to stop typing morning booking emails into RouteGrid by hand. Her dispatchers are not developers. If the software books the wrong truck, misses a rule or says "done" when nothing was booked, they are the ones who live with it.

Build a working first version of:

1. **A booking agent** that reads the morning inbox (`data/inbox/`) with an LLM, checks each email against `docs/dispatch-sop.md`, `data/accounts.csv` and `data/existing-bookings.json`, and calls a local RouteGrid client that matches `docs/routegrid-api.md`.
2. **A dispatcher screen** where an operator can follow what the agent did on each email: what it read, which rules passed or blocked, where it stopped and what to do next.

**Setup and choices**

- **Start from scratch:** There is no starter code. We recommend TypeScript, Node.js and React, with no external database or cloud setup required locally. The architecture and interface are yours to choose.
- **LLM provider:** Use whichever model provider and API key you already have (OpenAI, Anthropic, Gemini or local), or open our temporary Anthropic API key here: [link removed] (please use it only for the booking agent you build, not for your coding tool). Put keys in `.env`, which is already in `.gitignore`, so they are never committed.
- **Open questions:** Where the kickoff notes leave a product decision open, pick a direction for v1 and note what you assumed.
- **Checks and run instructions:** Add automated tests or checks for the behavior you think matters most, and include short instructions in `README.md` (or `RUN.md`) for how to run the app and tests locally.

**How we review your work**

Work the way you normally would with your coding agent. Asking questions or iterating with your agent does not earn or cost points on its own. Reviewers look at your session timeline, your code and tests, and your short video together, focusing on how you scoped the problem, designed for a real dispatcher, handled messy edge cases safely and verified what matters.

---

You have 180 minutes. Work the way you normally would with your coding agent. It won't start on anything until you tell it to.

We'll read your conversation with the agent afterwards, so write your thinking into your prompts: what you want, and why. If something in the brief is unclear, decide, and tell us what you assumed.

When you're finished, tell your agent "I'm done", and it will hand in your work. Then open the video link it shows you straight away to record a short video about your work: the assessment isn't finished until you've submitted it. When the time is up, hand in what you have. You can explain anything unfinished in the video.

Your time ends at 5:35 PM (the time on your computer).
