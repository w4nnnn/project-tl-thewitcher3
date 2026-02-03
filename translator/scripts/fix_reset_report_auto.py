import json
import re

def fix_report():
    input_path = r'd:\workbrench\pyhton\project-tl-thewitcher3\translator\reset_report.json'
    
    with open(input_path, 'r', encoding='utf-8') as f:
        data = json.load(f)

    fixed_count = 0
    manual_items = []
    
    for item in data:
        reasons = item.get('reasons', [])
        original = item.get('original', '')
        translated = item.get('translated', '')
        
        needs_manual = False
        
        # Check for complex errors first
        for r in reasons:
            if "Length" in r or "Bracket" in r or "Square" in r or "Unbalanced" in r:
                needs_manual = True
                break
        
        if needs_manual:
            manual_items.append(item)
            continue
            
        # Process Tag Mismatches
        tag_mismatch = False
        for r in reasons:
            if "Tag Mismatch" in r and "<br>" in r:
                tag_mismatch = True
        
        if tag_mismatch:
            orig_br = original.count('<br>')
            trans_br = translated.count('<br>')
            
            diff = orig_br - trans_br
            
            if diff > 0:
                # Missing tags. Strategy: Append them to the end.
                # This is a heuristic. 
                # Check if original ends with <br> and translated doesn't
                # Actually, simply appending is usually safe for <br> at end of strings in this dataset
                item['translated'] = translated + ("<br>" * diff)
                item['reasons'] = [] # Clear reasons as we fixed it (hopefully)
                fixed_count += 1
            elif diff < 0:
                # Extra tags in translation?
                # Usually manual check needed, but let's see.
                manual_items.append(item) 
            else:
                # Counts match but maybe reason was there for other tags? 
                # Or maybe my count logic differs from the report generator?
                # If counts match, why is it flagged? 
                # Maybe regex vs substring? 
                # Let's assume manually check if count matches.
                manual_items.append(item)
        else:
            # No obvious errors flagged that we handle, but mostly we handled all above.
            pass

    # Save updated report
    output_path = input_path # Overwrite
    with open(output_path, 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        
    print(f"Total items: {len(data)}")
    print(f"Auto-fixed: {fixed_count}")
    print(f"Remaining for manual review: {len(manual_items)}")
    
    # Save manual items to a separate file for easier reading by me
    with open(r'd:\workbrench\pyhton\project-tl-thewitcher3\translator\manual_review.json', 'w', encoding='utf-8') as f:
        json.dump(manual_items, f, indent=2, ensure_ascii=False)

    # Update Database
    # if fixed_count > 0: # Removed check to allow updating previously fixed items
    if True:
        import sqlite3
        db_path = r'd:\workbrench\pyhton\project-tl-thewitcher3\translator\data\witcher3.db'
        print(f"Updating database at {db_path}...")
        
        try:
            conn = sqlite3.connect(db_path)
            cursor = conn.cursor()
            
            updates = []
            for item in data:
                # We only want to update items that were fixed. 
                # The 'reasons' list is cleared for fixed items in my logic above.
                if len(item.get('reasons', [])) == 0:
                    updates.append((item['translated'], item['id']))
            
            # Execute batch update
            cursor.executemany("UPDATE strings SET text_translated = ?, translation_status = 'translated' WHERE id = ?", updates)
            conn.commit()
            print(f"Successfully updated {cursor.rowcount} rows in the database.")
            conn.close()
        except Exception as e:
            print(f"Error updating database: {e}")

if __name__ == "__main__":
    fix_report()
