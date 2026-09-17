import json
import base58

with open('.env', 'r') as f:
    lines = f.readlines()

new_lines = []
for line in lines:
    if line.startswith('ORACLE_PRIVATE_KEY='):
        key_str = line.split('=')[1].strip()
        key_list = json.loads(key_str)
        # O Oracle espera base58
        b58_key = base58.b58encode(bytes(key_list)).decode('ascii')
        new_lines.append(f'ORACLE_PRIVATE_KEY={b58_key}\n')
    else:
        new_lines.append(line)

with open('.env', 'w') as f:
    f.writelines(new_lines)
