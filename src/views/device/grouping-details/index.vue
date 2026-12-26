<script setup lang="ts">
import Page from '@tp/device-foundation/group-management/GroupDetails.vue'
import { provideGroupManagement } from '@tp/device-foundation/group-management/context'
import { groupManagementHost } from '../grouping/host'
provideGroupManagement(groupManagementHost)
</script>
<template><Page /></template>
