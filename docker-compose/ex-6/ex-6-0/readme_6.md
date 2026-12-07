web   : An Nginx server.
client: An Alpine Linux container that sends HTTP requests to Nginx.


# New concept: sleep infinity

Alpine is a lightweight Linux distribution. Unlike Nginx, it doesn't automatically start a long-running server.

Without a running process, its container would stop.

We use:
 command: sleep infinity


This keeps the container running so we can enter it and execute networking commands.
