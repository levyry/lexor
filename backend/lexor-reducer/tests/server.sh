#!/bin/bash
read -r line
res=$(./node_modules/.bin/ski eval -q --max 100000 --max-size 20000 "$line" 2>/dev/null)
if [ "$?" = "0" ] && [ -n "$res" ]; then
    printf 'OK:%s\n' "$res"
else
    printf 'ERR\n'
fi
