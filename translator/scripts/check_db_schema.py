import sqlite3
import os

db_path = r'd:\workbrench\pyhton\project-tl-thewitcher3\translator\data\witcher3.db'
if not os.path.exists(db_path):
    print(f"Database not found at {db_path}")
    exit(1)

try:
    conn = sqlite3.connect(db_path)
    cursor = conn.cursor()
    cursor.execute("PRAGMA table_info(strings)")
    columns = cursor.fetchall()
    print("Schema for 'strings' table:")
    for col in columns:
        print(col)
    conn.close()
except Exception as e:
    print(f"Error: {e}")
