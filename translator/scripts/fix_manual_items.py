import json

def apply_fixes():
    # Read the manually reviewed/edited file
    manual_review_path = r'd:\workbrench\pyhton\project-tl-thewitcher3\translator\manual_review.json'
    try:
        with open(manual_review_path, 'r', encoding='utf-8') as f:
            manual_items = json.load(f)
    except Exception as e:
        print(f"Error reading manual review file: {e}")
        return

    # Create a lookup map from the manual review items
    fixes = {item['id']: item['translated'] for item in manual_items}

    # Load the main report to update it (optional, but good for consistency)
    input_path = r'd:\workbrench\pyhton\project-tl-thewitcher3\translator\reset_report.json'
    
    with open(input_path, 'r', encoding='utf-8') as f:
        data = json.load(f)

    applied_count = 0
    
    for item in data:
        item_id = item.get('id')
        if item_id in fixes:
            item['translated'] = fixes[item_id]
            # Clear reasons as we fixed it manually
            item['reasons'] = []
            applied_count += 1
            
    # Save updated report
    with open(input_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        
    print(f"Applied manual fixes to {applied_count} items in reset_report.json.")

    # Update Database
    if len(fixes) > 0:
        import sqlite3
        db_path = r'd:\workbrench\pyhton\project-tl-thewitcher3\translator\data\witcher3.db'
        print(f"Updating database at {db_path}...")
        
        try:
            conn = sqlite3.connect(db_path)
            cursor = conn.cursor()
            
            updates = []
            # We iterate over the fixes dict directly to ensure we update everything the user provided
            for item_id, translated_text in fixes.items():
                updates.append((translated_text, item_id))
            
            # Execute batch update
            cursor.executemany("UPDATE strings SET text_translated = ?, translation_status = 'translated' WHERE id = ?", updates)
            conn.commit()
            print(f"Successfully updated {cursor.rowcount} rows in the database.")
            conn.close()
        except Exception as e:
            print(f"Error updating database: {e}")

if __name__ == "__main__":
    apply_fixes()
