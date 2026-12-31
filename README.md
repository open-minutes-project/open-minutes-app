# Open Minutes Project

**Find out what your local government decided.** The Open Minutes Project
gathers the records of public meetings, such as city councils, county
commissions and school boards, and makes them searchable in one place.

**[Visit openminutesproject.org](https://openminutesproject.org)**

## Why it exists

Public meetings are open to everyone, but following them is hard. Agendas,
minutes and recordings are spread across many government websites, minutes can
leave out the discussion, and a recording can run for hours. This project brings
those records together, so you can see what was said and decided without having
to know where to look.

## What you can do

- **Find your local government** by name or state, and see which of its councils
  and boards are covered.
- **Search** agendas, minutes and transcripts for a topic or name, and go
  straight to the matching passage.
- **Read a meeting** with its transcript, agenda, minutes and recording on one
  page, where they're available. Missing records are shown as missing.
- **Follow a public body** by email, calendar or RSS. You don't need an account.
- **Check the original.** Records link to the government's own copy, and to the
  Internet Archive's where there is one.

Many transcripts are made by software and contain mistakes. The government's own
records are the official ones.

## Is my town covered?

[Look it up](https://openminutesproject.org/find). The directory lists
governments in all 50 states and DC, but meetings are only collected for some of
them so far. If yours isn't one, you can request it from its listing after
signing in. An account takes no name or email address.

## Get involved

- **Something wrong or missing?** Use "Report a problem" on the meeting's page
  (you'll sign in first), or
  [open an issue](https://github.com/open-minutes-project/open-minutes-app/issues)
  about the site itself.
- **Want to add a source?** Each kind of government website is read by a small
  plugin. The [plugins repository][pr] explains how to write one.
- **Want to work on the app?** Start with the
  [development guide](docs/development.md).

## Documentation

| Document                                         | What it covers                                                                    |
| ------------------------------------------------ | --------------------------------------------------------------------------------- |
| [Plan](PLAN.md)                                  | Goals, design principles and what's left out                                      |
| [Glossary](GLOSSARY.md)                          | The terms used in the site and code                                               |
| [Development](docs/development.md)               | Local setup, code layout, commands, migrations                                    |
| [Deployment](docs/deployment.md)                 | How the site is deployed to Cloudflare                                            |
| [Administration](docs/administration.md)         | Admin accounts, recovery and the MCP server for AI apps                           |
| [National directory](docs/national-directory.md) | Census and ZIP code data, and how it's refreshed                                  |
| [Decisions](docs/adr)                            | Why things are built the way they are                                             |
| [Research](docs/research)                        | Background, including the [first bodies covered](docs/research/initial-bodies.md) |

## License

Code: [GNU Affero General Public License v3.0 or later](LICENSE)
(AGPL-3.0-or-later), as is the [plugins repository][pr]. Data: CC-BY. Government
documents are linked, not copied or relicensed.

[pr]: https://github.com/open-minutes-project/plugins
