---
id: dryer-sync
title: Change a dryer setting and sync it between 2 devices
keywords: máy sấy, dryer
---

## Preconditions
- A and B are signed in to the same SmartThings account and are in the same home.

## Steps
1. [A,B] Open SmartThings and go to the plugin of the same dryer (correct name and room).
2. [A] Record the current value of the item that will change.
3. [A] Make the requested change and save it. When editing a text field (for example the device name): tap the field once to focus it, without tapping the delete button or another field; select all existing content (long-press inside the field and choose "Select all", or tap 3 times); type the new value over the selected text, not at the end; check that the field contains only the new value, then tap "Save". Do not use fixed coordinates for the Save button because the layout may differ.
4. [A,B] Check the new value.

## PASS when
- A and B show the same new value.
- B shows the new value without reopening the app.

## Forbidden
- Do not change anything on B.
- Do not tap Remove, Delete, or Reset on the device.
- Do not turn the dryer on or start a drying cycle unless the request explicitly says so.

## Cleanup
- [A] Restore the changed value to its original value, using the same text-entry procedure as step 3 (select all, type the old value, Save).
