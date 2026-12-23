// Package flags switches features on and off without a new release.
//
// A Store on the server has the flags. A Client in every app has a copy of
// them, and answers the question "is it on for this user?" from the copy. There
// are three versions, and they differ in two points:
//
//	     how a client decides    how it learns of a change
//	v0   Everybody               Poll, every 30 seconds
//	v1   For                     Poll, every 30 seconds
//	v2   For                     Listen, at once
package flags
