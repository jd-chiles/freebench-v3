# Retrospective: Site-wide light teal research dashboard theme

The semantic Tailwind palette remap carried light text intended for dark chips into the light theme. Reviewing status-chip classes exposed a contrast risk, so the shared color tokens were adjusted before the final build. For later theme work, inspect utility classes by both foreground and background use, and do the final browser comparison after the last token change. The local preview connection failed after that adjustment, so the visual result remains explicitly blocked pending a remote candidate preview capture.
