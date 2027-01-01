> [!WARNING]
> **DEPRECATED:** This package was part of Dead Chat Reviver v3 and has been replaced by internal packages in v4. Do not use it in new projects.
> This repository is no longer maintained and is kept for reference only.

# dcr.js v1
A Wrapper for the DCR API, DB & Cache.  

## Installation
| Service | Command                  |
|---------|--------------------------|
| NPM     | `npm install dcr.js` |
| YARN    | `yarn add dcr.js`    |

## Changelog
### v1.0.14
* added `users` to cache

### v1.0.7
* API support added

### v1.0.3
* Added support for revives (`<Client>.revives#get()`)
* Removed `getAll` from all `get`s
* Changed `get(all, options)` to `get(id, options)`